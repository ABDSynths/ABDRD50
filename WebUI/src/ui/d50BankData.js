import { base64ToBytes, readZipEntriesAsync } from '@abdsynths/bank-manager-workspace';
import { parseD50BankBuffer } from '../bridge/d50KoaBinCodec.js';

export const D50_SCOPE_MODELS = ['abdrd50', 'abd-rd50', 'roland-d50', 'roland_d50', 'abd-mcx0x'];
export const D50_CATALOG = [
  { modelId: 'abdrd50', modelName: 'ABDRD50', brand: 'ABDSynths' },
  { modelId: 'roland-d50', modelName: 'Roland D-50', brand: 'Roland' },
  { modelId: 'abd-mcx0x', modelName: 'ABDMCX0X', brand: 'ABDSynths' },
];

export async function readManifestFromZip(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 22) return null;
  try {
    const entries = await readZipEntriesAsync(bytes, { maxFiles: 256, maxTotalBytes: 16 * 1024 * 1024 });
    const key = Array.from(entries.keys()).find((n) => n === 'manifest.json' || n.endsWith('/manifest.json'));
    if (!key) return null;
    return JSON.parse(new TextDecoder().decode(entries.get(key)));
  } catch { return null; }
}

export const d50Registry = {
  async decodeFile(bytes, hints) {
    const rel = String(hints?.relPath || '');
    if (/\.(syx|bin)$/i.test(rel)) {
      const patches = parseD50BankBuffer(bytes);
      return {
        modelId: 'roland-d50',
        confidence: patches.length ? 'high' : 'low',
        bankName: rel.split('/').pop() || 'D-50 SysEx Bank',
        author: 'Roland D-50 SysEx',
        presetCount: patches.length,
        formatId: /\.bin$/i.test(rel) ? 'roland_d50_bin' : 'roland_d50_syx',
      };
    }
    const m = await readManifestFromZip(bytes);
    const isAbd = m?.modelId === 'abdrd50' || m?.bankId === 'roland_d50' || /Roland_D50|ABDRD50|ABDSynths\/ABDRD50/i.test(rel);
    return {
      modelId: m?.modelId || hints?.folderModelId || (isAbd ? 'abdrd50' : 'roland-d50'),
      confidence: m?.modelId || hints?.folderModelId || isAbd ? 'high' : 'medium',
      bankName: m?.bankName || rel.split('/').pop() || '',
      author: m?.author || 'ABDSynths',
      presetCount: Array.isArray(m?.tones) ? m.tones.length : (Array.isArray(m?.waves) ? m.waves.length : 64),
      formatId: m?.formatId || 'abd_structured_rompler',
    };
  },
};

export function buildD50BuiltInBanks(meta = [], wsBanks = []) {
  const hasWsRom = Array.isArray(wsBanks) && wsBanks.some((b) => /roland_d50\.abdbank/i.test(String(b?.relPath || '')));
  if (hasWsRom || !meta.length) return [];
  return [{
    relPath: 'builtin:d50_factory_pn',
    id: 'd50-factory-pn',
    name: 'Roland D-50 Factory (PN-D50-00)',
    bankName: 'Roland D-50 Factory (PN-D50-00)',
    brand: 'Roland / ABDSynths',
    modelId: 'abdrd50',
    modelName: 'ABDRD50',
    kind: 'Banks',
    origin: 'factory',
    author: 'Roland PN-D50-00',
    presetCount: meta.length,
    presets: meta.map((p, idx) => ({
      index: idx,
      programIndex: p.index ?? idx,
      name: p.name || `Patch ${idx + 1}`,
      category: 'LA-50 Factory',
    })),
  }];
}

export async function readD50FileBytes(storageDriver, rel) {
  const res = await Promise.resolve(storageDriver?.readFile?.(rel, 'base64')).catch(() => null);
  if (res instanceof Uint8Array) return res;
  const rawB64 = typeof res === 'string' ? res : (res?.content || res?.data || '');
  return rawB64 ? base64ToBytes(rawB64) : null;
}

export async function loadD50BankPresets({ bank, meta = [], storageDriver }) {
  if (Array.isArray(bank?.presets) && bank.presets.length > 0) return bank.presets;
  const rel = String(bank?.relPath || '');
  if (bank?.id === 'd50-factory-pn') {
    const list = meta.map((p, idx) => ({ index: idx, programIndex: p.index ?? idx, name: p.name || `Patch ${idx + 1}`, category: 'LA-50' }));
    if (bank) bank.presets = list;
    return list;
  }
  if (rel) {
    const bytes = await readD50FileBytes(storageDriver, rel);
    if (bytes && /\.(syx|bin)$/i.test(rel)) {
      const list = parseD50BankBuffer(bytes).map((p, idx) => ({
        index: idx,
        name: p.name || `Patch ${idx + 1}`,
        syxHex: p.syxHex,
        category: 'SysEx .syx',
      }));
      if (bank) bank.presets = list;
      return list;
    }
    const m = await readManifestFromZip(bytes);
    if (m && Array.isArray(m.tones)) {
      const list = m.tones.map((tn, idx) => ({ index: idx, programIndex: idx, name: tn.name || `Patch ${idx + 1}`, category: tn.category || 'LA-50' }));
      if (bank) bank.presets = list;
      return list;
    }
  }
  return meta.map((p, idx) => ({ index: idx, programIndex: p.index ?? idx, name: p.name || `Patch ${idx + 1}`, category: 'LA-50' }));
}
