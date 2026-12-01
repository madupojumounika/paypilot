import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { requireAuth } from '../middleware/auth.js';
const router = Router();

const TRUSTED_DOMAINS = [
  'amazon.in',
  'flipkart.com',
  'croma.com',
  'reliancedigital.in',
  'vijaysales.com',
  'tatacliq.com',
  'jiomart.com',
  'boat-lifestyle.com',
  'jbl.com',
  'in.jbl.com',
  'sony.co.in',
  'oneplus.in',
  'samsung.com',
  'apple.com',
  'lenovo.com',
  'hp.com',
  'dell.com',
  'asus.com',
  'acer.com',
  'headphonezone.in',
  'myntra.com',
  'ajio.com',
  'decathlon.in',
];

const MERCHANT_LABELS = {
  'amazon.in': 'Amazon India',
  'flipkart.com': 'Flipkart',
  'croma.com': 'Croma',
  'reliancedigital.in': 'Reliance Digital',
  'vijaysales.com': 'Vijay Sales',
  'tatacliq.com': 'Tata CLiQ',
  'jiomart.com': 'JioMart',
  'boat-lifestyle.com': 'boAt',
  'jbl.com': 'JBL',
  'in.jbl.com': 'JBL India',
  'sony.co.in': 'Sony India',
  'oneplus.in': 'OnePlus India',
  'samsung.com': 'Samsung',
  'apple.com': 'Apple',
  'lenovo.com': 'Lenovo',
  'hp.com': 'HP',
  'dell.com': 'Dell',
  'asus.com': 'ASUS',
  'acer.com': 'Acer',
  'headphonezone.in': 'Headphone Zone',
  'myntra.com': 'Myntra',
  'ajio.com': 'AJIO',
  'decathlon.in': 'Decathlon',
};

function extractJson(raw) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(cleaned); } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('The AI provider returned an unreadable response.');
  }
}

function decodeHtml(value = '') {
  return String(value)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .trim();
}

function readAttributes(tag) {
  const attributes = {};
  for (const match of tag.matchAll(/([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attributes;
}

function metaContent(html, key) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const attributes = readAttributes(tag);
    const name = (attributes.property || attributes.name || attributes.itemprop || '').toLowerCase();
    if (name !== key.toLowerCase()) continue;
    const content = attributes.content || attributes.value;
    if (content) return decodeHtml(content);
  }
  return '';
}

function isTrustedDomain(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return TRUSTED_DOMAINS.some(domain => host === domain || host.endsWith('.' + domain));
  } catch { return false; }
}

function isLikelyProductImage(imageUrl, productUrl) {
  try {
    const image = new URL(imageUrl, productUrl);
    const page = new URL(productUrl);
    if (image.protocol !== 'https:' || image.href === page.href) return false;
    const path = image.pathname.toLowerCase();
    const full = (image.hostname + path).toLowerCase();
    if (/\.svg(?:$|\?)/i.test(path) || /logo|icon|sprite|banner|avatar|badge|megamenu|menu|header|footer|payment|flag|transparent-pixel|nav-sprite/.test(full)) return false;
    const host = page.hostname.replace(/^www\./, '');
    if (host === 'amazon.in') {
      return /(^|\.)m\.media-amazon\.com$|(^|\.)images-na\.ssl-images-amazon\.com$/.test(image.hostname)
        && /\/images\/i\//i.test(path)
        && !/\/g\//i.test(path);
    }
    return true;
  } catch { return false; }
}

function readProductImage(html, pageUrl) {
  const tags = html.match(/<img\b[^>]*>/gi) || [];
  const candidates = [];
  for (const tag of tags) {
    const attrs = readAttributes(tag);
    const context = [attrs.alt, attrs.id, attrs.class, attrs.itemprop].join(' ').toLowerCase();
    if (/logo|icon|sprite|banner|avatar|badge|payment|flag/.test(context)) continue;
    let source = attrs['data-old-hires'] || attrs['data-src'] || attrs['data-original'] || attrs['data-lazy-src'] || attrs.src || '';
    if (!source && attrs['data-a-dynamic-image']) {
      try { source = Object.keys(JSON.parse(decodeHtml(attrs['data-a-dynamic-image'])))[0] || ''; } catch {}
    }
    if (!source && attrs.srcset) source = attrs.srcset.split(',')[0].trim().split(/\s+/)[0];
    if (!source || source.startsWith('data:') || !isLikelyProductImage(source, pageUrl)) continue;
    try {
      const url = new URL(source, pageUrl);
      if (url.protocol !== 'https:') continue;
      const score = (/landingimage|product|main|gallery|hero|item|image|photo/.test(context) ? 4 : 0)
        + (attrs['data-old-hires'] || attrs['data-a-dynamic-image'] ? 3 : 0)
        + (attrs.alt ? 2 : 0)
        + (attrs.width && Number(attrs.width) >= 180 ? 1 : 0);
      candidates.push({ url: url.href, score });
    } catch {}
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.url || '';
}

function readStructuredProduct(html) {
  const scripts = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const script of scripts) {
    const raw = script.replace(/^<[\s\S]*?>/, '').replace(/<\/script>$/i, '');
    try {
      const parsed = JSON.parse(raw);
      const queue = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (queue.length) {
        const node = queue.shift();
        if (!node || typeof node !== 'object') continue;
        if (Array.isArray(node)) { queue.push(...node); continue; }
        if (node['@graph']) queue.push(...(Array.isArray(node['@graph']) ? node['@graph'] : [node['@graph']]));
        const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        if (types.some(type => String(type || '').toLowerCase() === 'product' || String(type || '').toLowerCase().endsWith('/product'))) {
          const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
          const imageValue = Array.isArray(node.image) ? node.image[0] : node.image;
          return {
            title: typeof node.name === 'string' ? node.name : '',
            image: typeof imageValue === 'string' ? imageValue : imageValue?.url || imageValue?.contentUrl || '',
            description: typeof node.description === 'string' ? node.description : '',
            price: offer?.price || offer?.lowPrice || '',
            currency: offer?.priceCurrency || '',
          };
        }
      }
    } catch {}
  }
  return null;
}

function isProductPageUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname.toLowerCase();
    const blocked = /\/content\/|\/collection\/|\/collections\/|\/category\/|\/categories\/|\/search(?:\/|$)|\/filter\/|\/listing\/|\/offers?\/|\/deals?\/|\/buying-guide|\/b\/|\/s(?:\/|$)|under[-/ ]?(?:rs|inr|₹)?[-/ ]?\d|\/(?:laptops?|mobiles?|phones?|tablets?|headphones?|earbuds?|smartwatches?)\/?$/i;
    if (blocked.test(path)) return false;
    if (host === 'amazon.in') return /\/(?:dp|gp\/product)\/[a-z0-9]{8,}/i.test(path);
    if (host === 'flipkart.com') return /\/p\/itm[a-z0-9]{6,}/i.test(path);
    if (host === 'croma.com') return /\/(?:p|product)\/[a-z0-9-]+(?:\.html?)?$/i.test(path);
    if (host === 'reliancedigital.in' || host === 'vijaysales.com' || host === 'lenovo.com' || host === 'jiomart.com') {
      return /\/p\/[a-z0-9-]+(?:\.html?)?$/i.test(path) || /\/product\/[a-z0-9-]+/i.test(path);
    }
    if (host === 'tatacliq.com') return /\/p-mp[a-z0-9]+/i.test(path);
    if (host === 'hp.com') return /\/(?:pdp|product)\/[a-z0-9-]+(?:\.html?)?$/i.test(path);
    if (host === 'dell.com') return /\/shop\/[a-z0-9-]+\/pd(?:\/|$)/i.test(path);
    if (host === 'asus.com' || host === 'acer.com') return /\/(?:store|shop)\/p\/[a-z0-9-]+(?:\.html?)?$/i.test(path);
    if (host === 'myntra.com') return /\/\d{5,}\/buy$/i.test(path);
    if (host === 'ajio.com') return /\/p\/[a-z0-9_]+$/i.test(path);
    return /\/(?:p|pd|ip|product|products|buy)\/[a-z0-9-]{4,}(?:\.html?)?$/i.test(path)
      || /\/shop\/buy-[a-z0-9-]+/i.test(path);
  } catch { return false; }
}

function looksLikeCategoryResult(item) {
  const titleAndUrl = [item.title, item.url].join(' ').toLowerCase();
  if (/\/(?:s|search|b)\b|\/content\/|\/collection\/|\/collections\/|\/category\/|\/categories\/|\/filter\/|\/buying-guide/i.test(item.url || '')) {
    return true;
  }
  return /\b(buying guide|top picks|best [a-z]+ under|price list|all [a-z]+|shop all|browse all|online shopping at amazon|online shopping store)\b/.test(titleAndUrl);
}

function normalizeProductText(value = '') {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function isAccessoryTitle(title = '') {
  return /\b(?:case for|case only|protective case|hard case|silicone case|cover for|pouch|carry(?:ing)? case|hard shell|protective shell|replacement|spare|ear ?pads?|ear cushions?|headband cushion|cable only|charging cable|adapter|dongle|holder|stand for|mount for|skin for|sleeve for|screen guard|tempered glass|decorative|storage box|box only|vr headset|virtual reality|jiodive)\b/i.test(String(title));
}

function isLowQualityProductTitle(title = '') {
  return /\bproduct\s+title\s+variations?\b|\btitle\s+variations?\s*[_-]?[a-z0-9]+/i.test(String(title))
    || /(?:^|\s)_[a-z0-9]{2,5}\b/i.test(String(title))
    || /^(?:amazon\.in|flipkart\.com|croma|just a moment|access denied|robot check)/i.test(String(title).trim());
}

function stripBudgetFromQuery(query = '') {
  return String(query)
    .replace(/\b(?:under|below|within|around|max(?:imum)?|budget(?:\s+of)?)\s*(?:₹|rs\.?|inr)?\s*[\d,]+(?:\s*(?:k|lakh))?/gi, ' ')
    .replace(/(?:₹|rs\.?|inr)\s*[\d,]+(?:\s*(?:k|lakh))?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesRequestedProduct(title = '', query = '') {
  const cleanTitle = normalizeProductText(title);
  const strippedQuery = stripBudgetFromQuery(query);
  const cleanQuery = normalizeProductText(strippedQuery);
  if (!cleanTitle || !cleanQuery || isAccessoryTitle(title)) return false;

  // Enforce explicit product model codes (e.g. WH-1000XM5, M2, K2), skipping RAM/storage/price numbers.
  const rawModels = strippedQuery.match(/\b(?=[a-z0-9-]*\d)[a-z]{1,6}[- ]?[a-z0-9-]{2,}\b/gi) || [];
  const modelIds = rawModels.filter(token => !/^\d+(?:gb|tb|mb|mah|hz|w|mm|k)?$/i.test(token.trim()));
  if (modelIds.length) {
    const matchedModel = modelIds.some(model => cleanTitle.includes(normalizeProductText(model)));
    if (!matchedModel) return false;
  }

  const categoryGroups = [
    { query: /\b(headphones?|headsets?|earbuds?|earphones?|tws|neckband)\b/i, title: /\b(headphones?|headsets?|earbuds?|earphones?|tws|neckband|airpods|buds|rockerz|tune|wh-|wf-|quietcomfort)\b/i },
    { query: /\b(laptops?|notebooks?|macbook|ultrabook)\b/i, title: /\b(laptops?|notebooks?|macbook|ideapad|vivobook|inspiron|pavilion|thinkpad|zenbook|victus|nitro|aspire|chromebook)\b/i },
    { query: /\b(smartphones?|mobiles?|phones?|iphone|5g phone)\b/i, title: /\b(smartphones?|mobiles?|phones?|iphone|galaxy|oneplus|pixel|redmi|realme|poco|vivo|iqoo|narzo|moto|5g)\b/i },
    { query: /\b(tablets?|ipad)\b/i, title: /\b(tablets?|ipad|tab)\b/i },
    { query: /\b(monitors?|displays?)\b/i, title: /\b(monitors?|display|uhd|fhd|qhd|ips)\b/i },
    { query: /\b(keyboards?)\b/i, title: /\b(keyboards?|keychron|mechanical)\b/i },
    { query: /\b(mice|mouse)\b/i, title: /\b(mice|mouse)\b/i },
    { query: /\b(speakers?|soundbar)\b/i, title: /\b(speakers?|soundbar|bluetooth speaker)\b/i },
    { query: /\b(watches?|smartwatch(?:es)?)\b/i, title: /\b(watch(?:es)?|smartwatch(?:es)?|band)\b/i },
    { query: /\b(cameras?)\b/i, title: /\b(cameras?|dslr|mirrorless|gopro)\b/i },
  ];
  const category = categoryGroups.find(group => group.query.test(strippedQuery));
  if (category && !category.title.test(title)) return false;

  if (modelIds.length || category) return true;
  const ignored = new Set([
    'the', 'for', 'with', 'and', 'under', 'below', 'within', 'budget', 'around',
    'amazon', 'india', 'flipkart', 'croma', 'wireless', 'bluetooth', 'noise',
    'cancelling', 'active', 'buy', 'price', 'best', 'new', 'good', 'top',
    'coding', 'gaming', 'work', 'office', 'study', 'students', 'camera', 'battery',
  ]);
  const words = cleanQuery.split(' ').filter(word => word.length > 2 && !ignored.has(word));
  if (!words.length) return true;
  return words.some(word => cleanTitle.includes(word));
}

function merchantName(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const exact = MERCHANT_LABELS[host];
    if (exact) return exact;
    const matchedDomain = Object.keys(MERCHANT_LABELS).find(domain => host.endsWith('.' + domain));
    return matchedDomain ? MERCHANT_LABELS[matchedDomain] : host;
  } catch { return 'Seller website'; }
}

function extractExplicitINRPrice(rawContent = '') {
  const text = String(rawContent).replace(/\r/g, '');
  const matches = [...text.matchAll(/(?:₹\s*|(?:\bINR\b|\bRs\.?)\s*)([\d,]+(?:\.\d{1,2})?)/gi)];
  for (const match of matches) {
    const amount = Number(String(match[1]).replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount < 99 || amount > 10000000) continue;
    const context = text.slice(Math.max(0, match.index - 90), Math.min(text.length, match.index + match[0].length + 90)).toLowerCase();
    if (/\b(?:emi|per month|\/month|monthly|cashback|coupon|discount|save|savings|mrp|list price|bank offer|exchange bonus|you save)\b/.test(context)) continue;
    return { amount, price: '₹' + amount.toLocaleString('en-IN'), source: 'seller_page_extract' };
  }
  return null;
}

function extractRetailerHtmlPrice(html = '', url = '') {
  const host = (() => {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
  })();

  // Amazon.in price patterns
  if (host === 'amazon.in') {
    const amazonWhole =
      html.match(/class=["'][^"']*priceToPay[^"']*["'][\s\S]{0,400}?class=["']a-price-whole["'][^>]*>\s*([\d,]+)/i)?.[1]
      || html.match(/class=["']a-price-whole["'][^>]*>\s*([\d,]+)/i)?.[1]
      || html.match(/"priceAmount"\s*:\s*([\d]+(?:\.\d{1,2})?)/i)?.[1];
    if (amazonWhole) {
      const amount = Number(String(amazonWhole).replace(/,/g, ''));
      if (Number.isFinite(amount) && amount >= 99 && amount <= 10000000) {
        return { amount, price: '₹' + amount.toLocaleString('en-IN'), source: 'amazon_html' };
      }
    }
  }

  // Flipkart price patterns
  if (host === 'flipkart.com') {
    const flipkartPrice =
      html.match(/class=["'][^"']*Nx9bqj[^"']*["'][^>]*>\s*₹\s*([\d,]+)/i)?.[1]
      || html.match(/"finalPrice"\s*:\s*\{[^}]*"decimalValue"\s*:\s*"?([\d.]+)"?/i)?.[1]
      || html.match(/"sellingPrice"\s*:\s*([\d]+)/i)?.[1];
    if (flipkartPrice) {
      const amount = Number(String(flipkartPrice).replace(/,/g, ''));
      if (Number.isFinite(amount) && amount >= 99 && amount <= 10000000) {
        return { amount, price: '₹' + amount.toLocaleString('en-IN'), source: 'flipkart_html' };
      }
    }
  }

  // Generic Indian store price patterns
  const genericJsonPrice =
    html.match(/"priceCurrency"\s*:\s*"INR"[\s\S]{0,120}?"price"\s*:\s*"?([\d,]+(?:\.\d{1,2})?)"?/i)?.[1]
    || html.match(/"price"\s*:\s*"?([\d,]+(?:\.\d{1,2})?)"?[\s\S]{0,120}?"priceCurrency"\s*:\s*"INR"/i)?.[1];
  if (genericJsonPrice) {
    const amount = Number(String(genericJsonPrice).replace(/,/g, ''));
    if (Number.isFinite(amount) && amount >= 99 && amount <= 10000000) {
      return { amount, price: '₹' + amount.toLocaleString('en-IN'), source: 'jsonld_inr' };
    }
  }
  return null;
}

function cleanSellerTitle(raw = '') {
  return decodeHtml(String(raw).replace(/<[^>]+>/g, ''))
    .replace(/\s+price in india\s*[-–|].*$/i, '')
    .replace(/\s*[-–|:]\s*(?:buy\s+.+online|amazon\.in|flipkart\.com|croma|reliance digital|vijay sales).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}
function normalizeSellerUrl(url = '') {
  try { const parsed = new URL(url); parsed.hash = ''; parsed.search = ''; return parsed.origin + parsed.pathname.replace(/\/+$/, ''); }
  catch { return String(url); }
}

function extractProductLinksFromHtml(html = '', baseUrl = '') {
  const discovered = [];
  const seen = new Set();
  for (const match of html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
    const rawHref = decodeHtml(match[1]);
    if (!rawHref || rawHref.startsWith('javascript:') || rawHref.startsWith('mailto:')) continue;
    try {
      const resolved = new URL(rawHref, baseUrl);
      resolved.hash = '';
      resolved.search = '';
      const cleanUrl = resolved.href;
      if (seen.has(cleanUrl)) continue;
      if (!isTrustedDomain(cleanUrl) || !isProductPageUrl(cleanUrl)) continue;
      seen.add(cleanUrl);
      discovered.push({ title: '', url: cleanUrl, content: '' });
      if (discovered.length >= 6) break;
    } catch {}
  }
  return discovered;
}

function productVariantIdentity(title = '') {
  return normalizeProductText(String(title).replace(/\s*[-–|,]?\s*(?:black|white|blue|pink|green|red|silver|grey|gray|beige|purple|gold|rose gold|midnight|starlight)\s*(?::\s*amazon\.in.*)?$/i, '').trim());
}

function groupColourVariants(products = []) {
  const groups = new Map();
  for (const product of products) {
    const key = productVariantIdentity(product.title);
    const variantMatch = String(product.title).match(/(?:^|[-–|,]\s*)(black|white|blue|pink|green|red|silver|grey|gray|beige|purple|gold|rose gold|midnight|starlight)\s*(?::\s*amazon\.in.*)?$/i);
    const variant = { title: product.title, label: variantMatch ? variantMatch[1][0].toUpperCase() + variantMatch[1].slice(1).toLowerCase() : 'Standard option', url: product.url, image: product.image || null, price: product.price || null, merchant: product.merchant, selectionToken: product.selectionToken || null };
    const existing = groups.get(key);
    if (existing) existing.variants.push(variant);
    else groups.set(key, { ...product, variants: [variant] });
  }
  return [...groups.values()].map(group => {
    if (group.variants.length < 2) return { ...group, variants: undefined };
    const priced = group.variants.filter(variant => variant.price);
    const preferred = priced[0] || group.variants[0];
    const { selectionToken, ...groupWithoutToken } = group;
    return { ...groupWithoutToken, title: group.title.replace(/\s*[-–|,]?\s*(?:black|white|blue|pink|green|red|silver|grey|gray|beige|purple|gold|rose gold|midnight|starlight)\s*(?::\s*amazon\.in.*)?$/i, '').trim(), url: preferred.url, image: preferred.image || group.image, price: preferred.price || null };
  });
}

async function fillMissingProductImages(products) {
  const needsEnrichment = products.filter(product => !product.image || !product.price);
  const apiKey = process.env.TAVILY_API_KEY;
  if (!needsEnrichment.length || !apiKey) return products;
  try {
    const response = await fetch('https://api.tavily.com/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        urls: needsEnrichment.slice(0, 6).map(product => product.url),
        extract_depth: 'advanced',
        include_images: true,
      }),
      signal: AbortSignal.timeout(7500),
    });
    if (!response.ok) return products;
    const payload = await response.json();
    const extractedByUrl = new Map((payload.results || []).map(result => [normalizeSellerUrl(result.url), result]));
    return products.map(product => {
      const extracted = extractedByUrl.get(normalizeSellerUrl(product.url));
      const rawContent = typeof extracted?.raw_content === 'string' ? extracted.raw_content : '';
      const extractedPrice = !product.price ? extractExplicitINRPrice(rawContent) : null;
      const images = Array.isArray(extracted?.images) ? extracted.images : [];
      if (product.image && !extractedPrice) return product;
      const candidates = images.map(image => ({
        url: typeof image === 'string' ? image : image?.url,
        description: typeof image === 'object' ? image?.description || '' : '',
      })).filter(image => {
        if (!image.url) return false;
        try {
          const parsed = new URL(image.url);
          return isLikelyProductImage(parsed.href, product.url);
        } catch { return false; }
      });
      const titleWords = product.title.toLowerCase().split(/\W+/).filter(word => word.length > 3);
      candidates.sort((a, b) => {
        const score = candidate => titleWords.reduce((total, word) => total + (candidate.description.toLowerCase().includes(word) ? 1 : 0), 0);
        return score(b) - score(a);
      });
      return { ...product, ...(product.image || !candidates[0] ? {} : { image: candidates[0].url }), ...(extractedPrice ? { price: extractedPrice.price, priceSource: extractedPrice.source } : {}) };
    });
  } catch {
    return products;
  }
}

async function expandCategoryPagesToProducts(searchResults) {
  const categoryCandidates = searchResults
    .filter(item => isTrustedDomain(item.url) && !isProductPageUrl(item.url))
    .slice(0, 3);
  if (!categoryCandidates.length) return [];
  const collected = [];
  await Promise.all(categoryCandidates.map(async item => {
    try {
      const response = await fetch(item.url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(4500),
      });
      if (!response.ok) return;
      const html = (await response.text()).slice(0, 900000);
      collected.push(...extractProductLinksFromHtml(html, item.url));
    } catch {}
  }));
  return collected;
}

async function enrichShoppingPages(searchResults, query, tavilyImages = []) {
  const directCandidates = searchResults.filter(item => {
    try {
      return isTrustedDomain(item.url)
        && isProductPageUrl(item.url)
        && !looksLikeCategoryResult(item)
        && !isLowQualityProductTitle(item.title);
    } catch { return false; }
  });

  let candidates = directCandidates;
  if (candidates.length < 4) {
    const expanded = await expandCategoryPagesToProducts(searchResults);
    const seenUrls = new Set(candidates.map(item => normalizeSellerUrl(item.url)));
    for (const extra of expanded) {
      const normalized = normalizeSellerUrl(extra.url);
      if (!seenUrls.has(normalized)) {
        seenUrls.add(normalized);
        candidates.push(extra);
      }
    }
  }
  candidates = candidates.slice(0, 8);

  const enriched = await Promise.all(candidates.map(async item => {
    const snippetPrice = extractExplicitINRPrice([item.title, item.content].join(' '));
    const fallbackTitle = cleanSellerTitle(item.title) || 'Product listing';
    const product = {
      title: fallbackTitle,
      url: item.url,
      image: null,
      description: item.content ? String(item.content).slice(0, 220) : null,
      price: snippetPrice?.price || null,
      priceSource: snippetPrice?.source || undefined,
      merchant: merchantName(item.url),
    };
    try {
      const response = await fetch(item.url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(5500),
      });
      if (!response.ok) {
        return isProductPageUrl(item.url) && !isLowQualityProductTitle(product.title) && matchesRequestedProduct(product.title, query) ? product : null;
      }
      const html = (await response.text()).slice(0, 1200000);
      const structured = readStructuredProduct(html);
      const title = metaContent(html, 'og:title') || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
      const image = metaContent(html, 'og:image') || metaContent(html, 'twitter:image') || readProductImage(html, item.url);
      const description = metaContent(html, 'og:description') || metaContent(html, 'description');
      const price = metaContent(html, 'product:price:amount') || metaContent(html, 'og:price:amount') || structured?.price;
      const currency = metaContent(html, 'product:price:currency') || structured?.currency || '';
      if (!isProductPageUrl(item.url)) return null;

      const resolvedTitle = structured?.title || title;
      const resolvedImage = structured?.image || image;
      const resolvedDescription = structured?.description || description;
      if (resolvedTitle) {
        const cleaned = cleanSellerTitle(resolvedTitle);
        if (cleaned && !isLowQualityProductTitle(cleaned)) product.title = cleaned;
      }
      if (isLowQualityProductTitle(product.title) || !matchesRequestedProduct(product.title, query)) return null;

      if (resolvedImage) {
        try {
          const imageUrl = new URL(resolvedImage, item.url);
          if (isLikelyProductImage(imageUrl.href, item.url)) product.image = imageUrl.href;
        } catch {}
      }
      if (!product.image && tavilyImages.length) {
        const hostMatch = tavilyImages.find(img => isLikelyProductImage(img, item.url));
        if (hostMatch) product.image = hostMatch;
      }
      if (resolvedDescription) product.description = decodeHtml(resolvedDescription).slice(0, 240);

      const numericPrice = String(price ?? '').replace(/[^\d.]/g, '');
      const inferredInr = !currency && /\.in$/i.test(new URL(item.url).hostname);
      if (numericPrice && /^\d+(?:\.\d+)?$/.test(numericPrice) && Number(numericPrice) >= 99 && (currency.toUpperCase() === 'INR' || inferredInr)) {
        product.price = '₹' + Number(numericPrice).toLocaleString('en-IN');
        product.priceSource = 'structured_meta';
      } else if (numericPrice && /^\d+(?:\.\d+)?$/.test(numericPrice) && Number(numericPrice) > 0 && currency) {
        product.price = currency.toUpperCase() + ' ' + Number(numericPrice).toLocaleString('en-IN');
      } else {
        const htmlPrice = extractRetailerHtmlPrice(html, item.url);
        if (htmlPrice) {
          product.price = htmlPrice.price;
          product.priceSource = htmlPrice.source;
        }
      }
    } catch {
      return isProductPageUrl(item.url) && !isLowQualityProductTitle(product.title) && matchesRequestedProduct(product.title, query) ? product : null;
    }
    return product;
  }));

  const unique = new Map();
  for (const product of enriched.filter(Boolean)) {
    try {
      const parsed = new URL(product.url);
      parsed.hash = '';
      parsed.search = '';
      const key = parsed.origin + parsed.pathname;
      const existing = unique.get(key);
      const score = value => (value.price ? 2 : 0) + (value.image ? 1 : 0) + (value.description ? 1 : 0);
      if (!existing || score(product) > score(existing)) unique.set(key, product);
    } catch {}
  }
  return [...unique.values()];
}

function buildSearchFallback(query, _searchResults, products, budget) {
  const pricedCount = products.filter(p => Boolean(p.price)).length;
  const summary = products.length
    ? 'Found ' + products.length + ' verified seller listing' + (products.length === 1 ? '' : 's') + ' matching “' + query + '”' + (pricedCount ? ' (' + pricedCount + ' with verified INR prices)' : '') + '. Sort by price, filter by seller, and choose an offer below to protect with spending rules.'
    : 'No individual seller product pages could be verified for “' + query + '” right now. Try searching a specific brand or product name (for example “Sony WH-CH720N” or “Lenovo IdeaPad Slim 5”).';
  const criteria = /\b(headphones?|headsets?|earbuds?|earphones?)\b/i.test(query)
    ? [
        { label: 'Active noise cancellation & sound profile', importance: 'nice-to-have' },
        { label: 'Battery life, comfort, mic clarity & Bluetooth version', importance: 'must-have' },
        { label: 'Verified INR price, seller warranty & return window', importance: 'must-have' },
      ]
    : /\b(laptops?|notebooks?)\b/i.test(query)
      ? [
          { label: 'Processor generation, RAM (16GB+) and SSD capacity', importance: 'must-have' },
          { label: 'Display panel, battery endurance & port selection', importance: 'must-have' },
          { label: 'Verified INR price, official warranty & return policy', importance: 'must-have' },
        ]
      : /\b(keyboards?)\b/i.test(query)
        ? [
            { label: 'Layout size, switch type & typing comfort', importance: 'must-have' },
            { label: 'Wired/wireless multi-device connectivity & battery', importance: 'must-have' },
            { label: 'Verified INR price & Indian seller warranty', importance: 'must-have' },
          ]
        : /\b(smartphones?|mobiles?|phones?)\b/i.test(query)
          ? [
              { label: 'Chipset performance, RAM/storage & 5G band support', importance: 'must-have' },
              { label: 'Camera sensor quality, display refresh rate & battery', importance: 'must-have' },
              { label: 'Verified INR price, warranty & seller rating', importance: 'must-have' },
            ]
          : [
              { label: 'Exact product specifications matching your use case', importance: 'must-have' },
              { label: 'Verified INR selling price within your budget', importance: 'must-have' },
              { label: 'Seller reputation, delivery speed & return policy', importance: 'nice-to-have' },
            ];
  const options = products.map(product => {
    const priceMatch = String(product.price || '').match(/(?:₹|\bINR\b|\bRs\.?\s*)([\d,]+(?:\.\d{1,2})?)/i);
    const amount = priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : null;
    const withinBudget = Number.isFinite(amount) && Number(budget) > 0 && amount <= Number(budget);
    return {
      product: product.title,
      merchant: product.merchant,
      price: product.price || null,
      reason: amount !== null
        ? (withinBudget ? 'Verified INR seller price within your budget. Review specs and warranty before requesting approval.' : Number(budget) > 0 && amount > Number(budget) ? 'Verified INR seller price exceeds your stated budget. Compare lower-priced alternatives.' : 'Verified INR seller price extracted from the merchant page.')
        : 'Individual product listing verified; open the seller page to confirm live checkout price.',
      verification: amount !== null ? 'verified' : 'unverified',
    };
  });
  return {
    summary: summary + (budget ? ' Active budget limit: ₹' + Number(budget).toLocaleString('en-IN') + '.' : ''),
    criteria,
    options,
    rejectedAlternatives: [],
    questions: products.length ? ['Filter by seller or sort by price below, then click "Choose & protect purchase" on your preferred listing.'] : ['Include a brand name or model (e.g. "Sony", "boAt", "JBL", "Lenovo") for direct Amazon/Flipkart product links.'],
    safetyNote: 'Seller pages and metadata can change. Confirm stock, delivery, taxes, and warranty on the seller page before checkout.',
  };
}

async function tavilySearch(apiKey, queryText, maxResults = 10, domains = TRUSTED_DOMAINS) {
  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query: queryText,
      search_depth: 'basic',
      max_results: maxResults,
      include_domains: domains,
      include_answer: false,
      include_images: true,
      include_raw_content: false,
    }),
    signal: AbortSignal.timeout(14000),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.detail || payload?.error || 'Tavily search failed');
  }
  return payload;
}

router.post('/plan', async (req, res) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  const budget = Number(req.body?.budget);
  if (query.length < 3 || query.length > 240) return res.status(400).json({ error: 'Describe what you want to buy (3–240 characters).' });
  if (req.body?.budget !== undefined && (!Number.isFinite(budget) || budget <= 0)) return res.status(400).json({ error: 'Budget must be a positive number.' });

  const { OPENROUTER_API_KEY, TAVILY_API_KEY } = process.env;
  if (!OPENROUTER_API_KEY || !TAVILY_API_KEY) {
    return res.status(503).json({ error: 'Free AI research is not configured. Add OPENROUTER_API_KEY and TAVILY_API_KEY to the server environment.' });
  }

  try {
    const cleanCoreQuery = stripBudgetFromQuery(query) || query;
    const [amazonBrandResult, flipkartCromaResult] = await Promise.allSettled([
      tavilySearch(TAVILY_API_KEY, cleanCoreQuery + ' buy online INR price', 8, [
        'amazon.in', 'croma.com', 'reliancedigital.in', 'vijaysales.com', 'sony.co.in', 'jbl.com', 'in.jbl.com', 'boat-lifestyle.com', 'lenovo.com', 'hp.com', 'dell.com', 'asus.com', 'acer.com', 'samsung.com', 'apple.com', 'oneplus.in',
      ]),
      tavilySearch(TAVILY_API_KEY, query + ' price India', 8, [
        'flipkart.com', 'tatacliq.com', 'jiomart.com', 'headphonezone.in', 'myntra.com', 'ajio.com', 'decathlon.in',
      ]),
    ]);

    const payloads = [amazonBrandResult, flipkartCromaResult]
      .filter(entry => entry.status === 'fulfilled')
      .map(entry => entry.value);
    if (!payloads.length) {
      return res.status(502).json({ error: 'Product web search failed. Check your Tavily key and quota.' });
    }

    const seenUrls = new Set();
    const searchResults = [];
    const tavilyImages = [];
    for (const payload of payloads) {
      for (const img of payload.images || []) {
        const imgUrl = typeof img === 'string' ? img : img?.url;
        if (imgUrl && /^https:\/\//i.test(imgUrl)) tavilyImages.push(imgUrl);
      }
      for (const item of payload.results || []) {
        if (!item?.url || /youtube\.com|youtu\.be/i.test(item.url)) continue;
        const normalized = normalizeSellerUrl(item.url);
        if (seenUrls.has(normalized)) continue;
        seenUrls.add(normalized);
        searchResults.push({
          title: String(item.title || '').slice(0, 240),
          url: item.url,
          content: String(item.content || '').slice(0, 1800),
        });
      }
    }
    if (!searchResults.length) return res.status(404).json({ error: 'No useful web results found. Try a more specific product search.' });

    const enrichedProducts = await enrichShoppingPages(searchResults, query, tavilyImages);
    const enrichedWithImages = await fillMissingProductImages(enrichedProducts);

    const sellerProducts = enrichedWithImages.map(product => {
      const priceMatch = String(product.price || '').match(/(?:₹|\bINR\b|\bRs\.?\s*)([\d,]+(?:\.\d{1,2})?)/i);
      const amountINR = priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : NaN;
      if (!Number.isFinite(amountINR) || amountINR <= 0 || !process.env.JWT_SECRET) return product;
      const selectionToken = jwt.sign(
        { type: 'purchase_selection', title: product.title, url: product.url, merchant: product.merchant, amountINR, currency: 'INR' },
        process.env.JWT_SECRET,
        { expiresIn: '15m' },
      );
      return { ...product, price: '₹' + amountINR.toLocaleString('en-IN'), selectionToken };
    });
    const productsWithImages = groupColourVariants(sellerProducts);

    const budgetLine = req.body?.budget !== undefined ? 'Maximum budget: INR ' + budget + '.' : 'No budget was supplied.';
    const compactProducts = productsWithImages.map(p => ({ title: p.title, merchant: p.merchant, price: p.price || null, url: p.url }));
    const prompt = [
      'You are PayPilot AI, a concise shopping research assistant for users in India.',
      'Use ONLY the supplied verified products and search results as evidence. Do not invent products, prices, merchants, or URLs.',
      budgetLine,
      'Return only valid JSON with this exact shape:',
      '{"summary":"string","criteria":[{"label":"string","importance":"must-have or nice-to-have"}],"options":[{"product":"string","merchant":"string or null","price":"string or null","reason":"string","verification":"verified or unverified"}],"rejectedAlternatives":[{"product":"string","reason":"string"}],"questions":["string"],"safetyNote":"string"}',
      'Verified products: ' + JSON.stringify(compactProducts),
      'Search snippets: ' + JSON.stringify(searchResults.slice(0, 6)),
      'User request: ' + query,
    ].join('\n');

    let raw = '';
    let usedFallback = false;
    let result;
    try {
      const aiResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + OPENROUTER_API_KEY,
          'Content-Type': 'application/json',
          'X-Title': 'PayPilot AI',
        },
        body: JSON.stringify({
          model: process.env.OPENROUTER_MODEL || 'openrouter/free',
          messages: [
            { role: 'system', content: 'You produce concise, evidence-based shopping comparisons in valid JSON only.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0.2,
          max_tokens: 1200,
        }),
        signal: AbortSignal.timeout(14000),
      });
      const aiPayload = await aiResponse.json();
      if (!aiResponse.ok) {
        const providerMessage = aiPayload?.error?.message || 'HTTP ' + aiResponse.status;
        throw new Error('OpenRouter returned ' + providerMessage);
      }
      const messageContent = aiPayload.choices?.[0]?.message?.content;
      raw = typeof messageContent === 'string'
        ? messageContent
        : Array.isArray(messageContent)
          ? messageContent.map(part => typeof part === 'string' ? part : part?.text || '').join('\n')
          : '';
      if (!raw.trim()) usedFallback = true;
    } catch (error) {
      usedFallback = true;
      console.warn('OpenRouter unavailable; continuing with verified seller comparison:', error.message);
    }

    if (raw.trim()) {
      try { result = extractJson(raw); }
      catch { usedFallback = true; }
    }
    if (usedFallback || !result || !Array.isArray(result.options)) {
      result = buildSearchFallback(query, searchResults, productsWithImages, budget);
    }

    const verifiedProducts = productsWithImages;
    result.options = (Array.isArray(result.options) ? result.options : []).flatMap(option => {
      const candidate = normalizeProductText(option?.product || '');
      if (!candidate) return [];
      const match = verifiedProducts.find(product => {
        const title = normalizeProductText(product.title);
        return candidate === title || candidate.includes(title) || title.includes(candidate);
      });
      return match ? [{ ...option, product: match.title, merchant: match.merchant, price: match.price || null, verification: match.price ? 'verified' : 'unverified' }] : [];
    });
    if (verifiedProducts.length && !result.options.length) {
      result.options = buildSearchFallback(query, searchResults, verifiedProducts, budget).options;
    }

    const fallbackResult = buildSearchFallback(query, searchResults, productsWithImages, budget);
    if (!Array.isArray(result.criteria) || !result.criteria.length) result.criteria = fallbackResult.criteria;
    result.criteria = result.criteria.filter(item => item && typeof item.label === 'string' && typeof item.importance === 'string').slice(0, 8);
    if (!Array.isArray(result.questions) || !result.questions.length) result.questions = fallbackResult.questions;
    result.questions = result.questions.filter(question => typeof question === 'string').slice(0, 6);
    if (typeof result.summary !== 'string' || !result.summary.trim()) result.summary = fallbackResult.summary;
    if (typeof result.safetyNote !== 'string' || !result.safetyNote.trim()) result.safetyNote = fallbackResult.safetyNote;
    if (!Array.isArray(result.rejectedAlternatives)) result.rejectedAlternatives = [];
    result.rejectedAlternatives = result.rejectedAlternatives.slice(0, 5).filter(option => option && typeof option.product === 'string' && typeof option.reason === 'string');

    const productUrls = new Set(productsWithImages.flatMap(product => [product.url, ...(product.variants || []).map(variant => variant.url)]));
    const safeSources = searchResults
      .filter(source => {
        try { return new URL(source.url).protocol === 'https:' && !looksLikeCategoryResult(source); } catch { return false; }
      })
      .filter(source => !productUrls.size || productUrls.has(source.url))
      .slice(0, 10)
      .map(({ title, url }) => ({ title: title || merchantName(url), url }));

    return res.json({
      result,
      products: productsWithImages,
      sources: safeSources,
      provider: usedFallback ? 'Verified Seller Discovery (Tavily + Live Page Extraction)' : 'AI + Verified Seller Discovery',
      note: 'Confirm live price, stock, and seller warranty on the merchant website before purchasing.',
    });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError' || /timed out|timeout|aborted/i.test(error?.message || '');
    console.error(timedOut ? 'Shopping research timed out during web search:' : 'Shopping research failed:', error.message);
    return res.status(502).json({
      error: timedOut
        ? 'Product search took too long to respond. Please try again in a moment or use a more specific product search.'
        : 'Shopping research is temporarily unavailable. Please retry.',
    });
  }
});

router.post('/confirm-price', requireAuth, (req, res) => {
  const { title, url, merchant, amountINR } = req.body || {};
  const amount = Number(amountINR);
  if (typeof title !== 'string' || !title.trim() || typeof merchant !== 'string' || !merchant.trim()) {
    return res.status(400).json({ error: 'Product title and merchant are required.' });
  }
  if (typeof url !== 'string' || !isTrustedDomain(url) || !isProductPageUrl(url)) {
    return res.status(400).json({ error: 'A verified retailer product URL is required.' });
  }
  if (!Number.isFinite(amount) || amount < 1 || amount > 10000000) {
    return res.status(400).json({ error: 'Enter a valid INR seller price greater than ₹0.' });
  }
  if (!process.env.JWT_SECRET) {
    return res.status(503).json({ error: 'Server signing secret is not configured.' });
  }
  const rounded = Math.round(amount * 100) / 100;
  const formattedPrice = '₹' + rounded.toLocaleString('en-IN');
  const selectionToken = jwt.sign(
    {
      type: 'purchase_selection',
      title: title.trim(),
      url,
      merchant: merchant.trim(),
      amountINR: rounded,
      currency: 'INR',
      userConfirmed: true,
    },
    process.env.JWT_SECRET,
    { expiresIn: '15m' },
  );
  return res.json({ price: formattedPrice, amountINR: rounded, selectionToken });
});

export default router;
