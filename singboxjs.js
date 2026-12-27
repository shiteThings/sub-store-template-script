const { type, name } = $arguments;
const compatible_outbound = {
  tag: 'COMPATIBLE',
  type: 'direct',
};

let compatible;
let config = JSON.parse($files[0]);

// 1. 拉取订阅节点，目标格式为 sing-box
let proxies = await produceArtifact({
  name,
  type: /^1$|col/i.test(type) ? 'collection' : 'subscription',
  platform: 'sing-box',
  produceType: 'internal',
  produceOpts: {
    'include-unsupported-proxy': false,
  },
});

// 2. 清理 1.14 不兼容字段 + 全局防重名处理
const existingTags = new Set([
  ...(Array.isArray(config.outbounds) ? config.outbounds.map((o) => o.tag) : []),
  ...(Array.isArray(config.endpoints) ? config.endpoints.map((e) => e.tag) : []),
]);

proxies.forEach((p) => {
  // 清理 Hysteria2 过时的 certificate_sha256 字段
  if (p.tls && typeof p.tls === 'object') {
    if ('certificate_sha256' in p.tls) {
      delete p.tls.certificate_sha256;
      p.tls.insecure = true;
    }
  }

  // 检查并重命名重复的 tag
  let baseTag = p.tag;
  let counter = 1;
  while (existingTags.has(p.tag)) {
    p.tag = `${baseTag}_${counter++}`;
  }
  existingTags.add(p.tag);
});

// 3. 将处理后的真实节点追加到模板 outbounds 末尾
config.outbounds.push(...proxies);

// 4. 按分组名称自动匹配并注入节点 tag
const regionRegex = {
  '🇭🇰 香港节点': /港|HK|Hong Kong|HongKong/i,
  '🇸🇬 新加坡节点': /坡|狮城|SG|Singapore/i,
  '🇯🇵 日本节点': /日|东京|大阪|JP|Japan/i,
  '🇺🇸 美国节点': /美|波特兰|达拉斯|俄勒冈|凤凰城|费利蒙|硅谷|拉斯维加斯|洛杉矶|圣何塞|圣克拉拉|西雅图|芝加哥|US|United States/i,
};

config.outbounds.forEach((i) => {
  if (['♻️ 自动选择', '🌐 全部节点'].includes(i.tag)) {
    i.outbounds.push(...getTags(proxies));
  }
  if (regionRegex[i.tag]) {
    i.outbounds.push(...getTags(proxies, regionRegex[i.tag]));
  }
});

// 5. 兜底处理：若某个地区没有匹配到任何节点，自动填入 COMPATIBLE 防止 missing tags 报错
config.outbounds.forEach((i) => {
  if (Array.isArray(i.outbounds) && i.outbounds.length === 0) {
    if (!compatible) {
      config.outbounds.push(compatible_outbound);
      compatible = true;
    }
    i.outbounds.push(compatible_outbound.tag);
  }
});

$content = JSON.stringify(config, null, 2);

function getTags(proxies, regex) {
  return (regex ? proxies.filter((p) => regex.test(p.tag)) : proxies).map((p) => p.tag);
}
