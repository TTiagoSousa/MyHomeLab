import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { darkPalette, type Frame_Palette } from './mailTheme';

interface Mail_Html_Frame_Props {
  html: string;
  showImages: boolean;
  dark: boolean;
  showQuotes: boolean;
  onBlockedImages: (blocked: boolean) => void;
  onQuotes: (found: boolean) => void;
}

const REMOTE = /^(https?:)?\/\//i;
const QUOTES = '.gmail_quote, .gmail_quote_container, blockquote[type="cite"], .yahoo_quoted, .moz-cite-prefix, #divRplyFwdMsg, #divRplyFwdMsg ~ *, #appendonsend ~ *';
const OUTLOOK_HEADER = /^(from|de|von|da|enviado por)\s*:/i;
const REINVERT = 'img, video, picture, canvas, svg image, [style*="background-image"], [background]';
const IMPORT_RULE = /@import[^;]*;?/gi;

const contentPolicy = (showImages: boolean) => {
  const remote = showImages ? ' https: http:' : '';
  return `default-src 'none'; style-src 'unsafe-inline'; img-src data: blob: cid:${remote}; media-src data: blob:${remote}; font-src data:${remote}`;
};

const sanitize = (html: string, showImages: boolean) => {
  let blocked = false;
  const purify = DOMPurify();
  purify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
    if (showImages) return;
    for (const attribute of ['src', 'srcset', 'background', 'poster']) {
      const value = node.getAttribute(attribute);
      if (value && REMOTE.test(value)) {
        node.removeAttribute(attribute);
        blocked = true;
      }
    }
    const style = node.getAttribute('style');
    if (style && /url\(\s*['"]?(https?:)?\/\//i.test(style)) {
      node.setAttribute('style', style.replace(/url\([^)]*\)/gi, 'none'));
      blocked = true;
    }
  });
  purify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName !== 'style') return;
    const css = node.textContent ?? '';
    if (/@import/i.test(css)) node.textContent = css.replace(IMPORT_RULE, '');
    if (showImages) return;
    const rest = node.textContent ?? '';
    if (/url\(\s*['"]?(https?:)?\/\//i.test(rest) || /image-set\(/i.test(rest)) {
      node.textContent = rest.replace(/url\([^)]*\)/gi, 'none');
      blocked = true;
    }
  });
  const clean = purify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick'],
    ADD_ATTR: ['target'],
  });
  return { clean, blocked };
};

const baseCss = (palette: Frame_Palette | null) => `
  html{background:${palette ? palette.background : '#ffffff'};}
  body{margin:0 auto;max-width:760px;padding:20px 24px;color:${palette ? palette.text : '#1f2328'};font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word;}
  img{max-width:100%;height:auto;}
  table{max-width:100% !important;}
  td,th{word-break:break-word;}
  pre{white-space:pre-wrap;}
  a{color:${palette ? palette.link : '#0b57d0'};}
  blockquote{margin:0 0 0 .4em;padding-left:.9em;border-left:3px solid ${palette ? palette.line : '#d0d7de'};color:${palette ? palette.faint : '#57606a'};}
  html.mhl-hide-quotes .mhl-quote{display:none !important;}
`;

const darkCss = `
  html{filter:invert(1) hue-rotate(180deg);}
  ${REINVERT}{filter:invert(1) hue-rotate(180deg);}
`;

const outlookQuotes = (doc: Document) => {
  const header = [...doc.querySelectorAll<HTMLElement>('[style*="border-top"]')].find(
    (node) => /solid\s*#(e1e1e1|b5c4df)/i.test(node.getAttribute('style') ?? '') && OUTLOOK_HEADER.test((node.textContent ?? '').trim()),
  );
  if (!header) return [];
  const nodes: Element[] = [];
  let current: Element | null = header;
  while (current) {
    nodes.push(current);
    current = current.nextElementSibling;
  }
  return nodes;
};

const buildDocument = (clean: string, palette: Frame_Palette | null, showQuotes: boolean, showImages: boolean) => {
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  const quotes = [...doc.querySelectorAll(QUOTES), ...outlookQuotes(doc)];
  quotes.forEach((node) => node.classList.add('mhl-quote'));
  const outside = doc.body.cloneNode(true) as HTMLElement;
  outside.querySelectorAll('.mhl-quote').forEach((node) => node.remove());
  const found = quotes.length > 0 && (outside.textContent ?? '').trim().length > 0;
  if (!found) quotes.forEach((node) => node.classList.remove('mhl-quote'));
  const base = doc.createElement('style');
  base.textContent = baseCss(palette);
  doc.head.prepend(base);
  const policy = doc.createElement('meta');
  policy.setAttribute('http-equiv', 'Content-Security-Policy');
  policy.setAttribute('content', contentPolicy(showImages));
  doc.head.prepend(policy);
  if (palette) {
    const invert = doc.createElement('style');
    invert.textContent = darkCss;
    doc.head.append(invert);
  }
  if (found && !showQuotes) doc.documentElement.classList.add('mhl-hide-quotes');
  return { srcDoc: `<!DOCTYPE html>${doc.documentElement.outerHTML}`, found };
};

const Mail_Html_Frame = ({ html, showImages, dark, showQuotes, onBlockedImages, onQuotes }: Mail_Html_Frame_Props) => {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);
  const { clean, blocked } = useMemo(() => sanitize(html, showImages), [html, showImages]);
  const { srcDoc, found } = useMemo(() => buildDocument(clean, dark ? darkPalette() : null, showQuotes, showImages), [clean, dark, showQuotes, showImages]);

  useEffect(() => {
    onBlockedImages(blocked);
  }, [blocked]);

  useEffect(() => {
    onQuotes(found);
  }, [found]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const body = frame.contentDocument?.body;
      if (body) setHeight(Math.min(Math.max(Math.ceil(body.getBoundingClientRect().bottom), 40), 30000));
    };
    const observer = new ResizeObserver(measure);
    const attach = () => {
      measure();
      const body = frame.contentDocument?.body;
      if (body) observer.observe(body);
      frame.contentDocument?.querySelectorAll('img').forEach((image) => image.addEventListener('load', measure));
    };
    frame.addEventListener('load', attach);
    return () => {
      frame.removeEventListener('load', attach);
      observer.disconnect();
    };
  }, [srcDoc]);

  return (
    <iframe
      ref={frameRef}
      className={`Mail_Html_Frame${dark ? ' dark' : ''}`}
      title='email'
      sandbox='allow-same-origin allow-popups allow-popups-to-escape-sandbox'
      srcDoc={srcDoc}
      scrolling='no'
      style={{ height }}
    />
  );
};

export default Mail_Html_Frame;
