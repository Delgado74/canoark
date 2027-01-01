const NfcTech = {
  Ndef: 'Ndef',
};

const Ndef = {
  TNF_WELL_KNOWN: 0x01,
  TNF_ABSOLUTE_URI: 0x03,
  RTD_TEXT: [0x54],
  RTD_URI: [0x55],
  isType: (record: { tnf?: number; type?: number[] }, tnf: number, type: number[]) =>
    record.tnf === tnf &&
    Array.isArray(record.type) &&
    record.type.length === type.length &&
    record.type.every((b, idx) => b === type[idx]),
  uri: {
    decodePayload: (bytes: Uint8Array) => {
      const prefixes = [
        '',
        'http://www.',
        'https://www.',
        'http://',
        'https://',
      ];
      const prefix = prefixes[bytes[0]] ?? '';
      return prefix + Buffer.from(bytes.slice(1)).toString('utf8');
    },
  },
  text: {
    decodePayload: (bytes: Uint8Array) => {
      const langLen = bytes[0] & 0x3f;
      return Buffer.from(bytes.slice(1 + langLen)).toString('utf8');
    },
  },
  util: {
    bytesToString: (bytes: Uint8Array) => Buffer.from(bytes).toString('utf8'),
  },
};

const NfcManager = {
  isSupported: jest.fn(async () => false),
  isEnabled: jest.fn(async () => false),
  start: jest.fn(async () => undefined),
  requestTechnology: jest.fn(async () => NfcTech.Ndef),
  getTag: jest.fn(async () => null),
  cancelTechnologyRequest: jest.fn(async () => undefined),
  goToNfcSetting: jest.fn(async () => undefined),
};

module.exports = {
  __esModule: true,
  default: NfcManager,
  NfcTech,
  Ndef,
};
