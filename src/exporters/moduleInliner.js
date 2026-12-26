import { init, parse } from 'es-module-lexer';
import { toBase64 } from '../core/bytes.js';

/**
 * Gom một cây ES Modules thành import map chứa toàn `data:` URL, chạy được từ file://
 * mà không cần mạng. Mỗi module giữ nguyên là một module (không ghép mã) nên phạm vi biến,
 * thứ tự nạp và import vòng đều đúng như bản gốc.
 *
 * Giới hạn có chủ đích: phần chỉ-xem không được dùng `import()` động hay `import.meta`.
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
        throw new Error(`Module ${url} dùng cú pháp "${item.type}", không thể nhúng vào file độc lập.`);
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

/** Phân giải như trình duyệt: đường dẫn tương đối tính từ module cha, rồi mới tra import map của trang. */
function resolveSpecifier(specifier, base) {
  const isPath = /^(\.{0,2}\/|[a-z]+:)/i.test(specifier);
  return import.meta.resolve(isPath ? new URL(specifier, base).href : specifier);
}

/** Tải CSS và nhúng mọi `url(...)` (font chữ) thành data URL. */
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
    throw new Error('Không tải được thư viện để đóng gói. Lúc xuất file cần có mạng; file xuất ra thì không cần.');
  }
  if (!response.ok) throw new Error(`Không tải được ${url} (mã ${response.status}).`);
  return response;
}

const fetchText = async (url) => (await fetchOk(url)).text();
