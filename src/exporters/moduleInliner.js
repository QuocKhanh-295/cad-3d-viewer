import { init, parse } from 'es-module-lexer';
import { toBase64 } from '../core/bytes.js';

/**
 * Collects an ES module tree into an import map made only of `data:` URLs, so it runs from file://
 * without a network. Every module stays a separate module (no code is merged), which keeps scoping,
 * evaluation order and circular imports exactly as in the original.
 *
 * Deliberate limitation: view-only code must not use dynamic `import()` or `import.meta`.
 */
export async function inlineModules(entryUrl) {
  await init;
  /** @type {Map<string, {key: string, code: string}>} */
  const modules = new Map();

  const visit = async (url) => {
    if (modules.has(url)) return;
    const record = { key: `app/${modules.size}-${url.split('/').pop()}`, code: '' };
    modules.set(url, record);

    const source = await fetchText(url);
    const [imports] = parse(source, url);
    const links = imports.map((item) => {
      if (item.type !== 'static' && item.type !== 'reexport-star') {
        throw new Error(`Module ${url} uses "${item.type}" syntax, which cannot be embedded in a standalone file.`);
      }
      return { start: item.start, end: item.end, url: resolveSpecifier(item.specifier, url) };
    });
    await Promise.all(links.map((link) => visit(link.url)));

    let code = '';
    let cursor = 0;
    for (const link of links.sort((a, b) => a.start - b.start)) {
      code += source.slice(cursor, link.start) + modules.get(link.url).key;
      cursor = link.end;
    }
    record.code = code + source.slice(cursor);
  };
  await visit(entryUrl);

  const encoder = new TextEncoder();
  const imports = {};
  for (const { key, code } of modules.values()) {
    imports[key] = `data:text/javascript;base64,${toBase64(encoder.encode(code))}`;
  }
  return { entry: modules.get(entryUrl).key, imports };
}

/** Resolves like the browser: relative paths against the parent module first, then the page's import map. */
function resolveSpecifier(specifier, base) {
  const isPath = /^(\.{0,2}\/|[a-z]+:)/i.test(specifier);
  return import.meta.resolve(isPath ? new URL(specifier, base).href : specifier);
}

/** Fetches a stylesheet and embeds every `url(...)` (fonts) as a data URL. */
export async function inlineStylesheet(cssUrl) {
  const css = await fetchText(cssUrl);
  const urls = [...new Set([...css.matchAll(/url\((['"]?)(?!data:)([^'")]+)\1\)/g)].map((match) => match[2]))];
  const embedded = new Map(await Promise.all(urls.map(async (url) => {
    const response = await fetchOk(new URL(url, cssUrl).href);
    const mime = url.endsWith('.woff2') ? 'font/woff2' : response.headers.get('content-type');
    return [url, `data:${mime};base64,${toBase64(await response.arrayBuffer())}`];
  })));
  return css.replace(/url\((['"]?)(?!data:)([^'")]+)\1\)/g, (_, __, url) => `url(${embedded.get(url)})`);
}

async function fetchOk(url) {
  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error('The libraries to embed could not be downloaded. Exporting needs an internet connection; the exported file does not.');
  }
  if (!response.ok) throw new Error(`Could not download ${url} (status ${response.status}).`);
  return response;
}

const fetchText = async (url) => (await fetchOk(url)).text();
