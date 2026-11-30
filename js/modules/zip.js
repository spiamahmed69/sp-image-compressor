/* SP Image Compressor — minimal ZIP writer (stored entries, no compression).
   Self-contained: builds a valid ZIP archive from Uint8Array file data using
   the standard ZIP local-file-header + central-directory format (PKZIP APPNOTE).
   CRC-32 uses the standard IEEE polynomial (0xEDB88320). No external code. */
(function (global) {
  'use strict';

  var CRC_TABLE = null;
  function crcTable() {
    if (CRC_TABLE) return CRC_TABLE;
    CRC_TABLE = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE[n] = c >>> 0;
    }
    return CRC_TABLE;
  }

  function crc32(data) {
    var table = crcTable();
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < data.length; i++) {
      crc = table[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function u16(v) { return [v & 0xFF, (v >> 8) & 0xFF]; }
  function u32(v) { return [v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >> 24) & 0xFF]; }

  // DOS date/time (local time). Year is stored as years since 1980, clamped.
  function dosDateTime(d) {
    var year = Math.max(1980, Math.min(2107, d.getFullYear()));
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
    var date = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | (d.getDate() & 31);
    return { time: time, date: date };
  }

  // files: [{ name: string, data: Uint8Array }]
  // Returns a Blob of type application/zip. Throws on bad input.
  function createZip(files) {
    if (!Array.isArray(files) || files.length === 0) throw new Error('createZip needs at least one file.');
    var encoder = new TextEncoder();
    var parts = [];
    var central = [];
    var offset = 0;
    var now = dosDateTime(new Date());

    files.forEach(function (f) {
      if (typeof f.name !== 'string' || !f.name) throw new Error('Each ZIP entry needs a name.');
      if (!(f.data instanceof Uint8Array)) throw new Error('Entry "' + f.name + '" data must be a Uint8Array.');
      var nameBytes = encoder.encode(f.name);
      var crc = crc32(f.data);
      var header = [];
      header.push(0x50, 0x4B, 0x03, 0x04);       // local file header signature "PK\x03\x04"
      header.push.apply(header, u16(20));         // version needed to extract
      header.push.apply(header, u16(0x0800));     // general purpose flag: UTF-8 filenames
      header.push.apply(header, u16(0));          // compression method 0 = stored
      header.push.apply(header, u16(now.time));
      header.push.apply(header, u16(now.date));
      header.push.apply(header, u32(crc));
      header.push.apply(header, u32(f.data.length));
      header.push.apply(header, u32(f.data.length));
      header.push.apply(header, u16(nameBytes.length));
      header.push.apply(header, u16(0));          // extra field length
      var headerBytes = new Uint8Array(header);
      parts.push(headerBytes, nameBytes, f.data);

      var cent = [];
      cent.push(0x50, 0x4B, 0x01, 0x02);          // central directory signature "PK\x01\x02"
      cent.push.apply(cent, u16(20));             // version made by
      cent.push.apply(cent, u16(20));             // version needed to extract
      cent.push.apply(cent, u16(0x0800));
      cent.push.apply(cent, u16(0));
      cent.push.apply(cent, u16(now.time));
      cent.push.apply(cent, u16(now.date));
      cent.push.apply(cent, u32(crc));
      cent.push.apply(cent, u32(f.data.length));
      cent.push.apply(cent, u32(f.data.length));
      cent.push.apply(cent, u16(nameBytes.length));
      cent.push.apply(cent, u16(0));              // extra
      cent.push.apply(cent, u16(0));              // comment
      cent.push.apply(cent, u16(0));              // disk number start
      cent.push.apply(cent, u16(0));              // internal attributes
      cent.push.apply(cent, u32(0));              // external attributes
      cent.push.apply(cent, u32(offset));          // offset of local header
      central.push(new Uint8Array(cent), nameBytes);
      offset += headerBytes.length + nameBytes.length + f.data.length;
    });

    var centralOffset = offset;
    var centralSize = 0;
    central.forEach(function (p) { centralSize += p.length; });

    var end = [];
    end.push(0x50, 0x4B, 0x05, 0x06);             // end of central directory "PK\x05\x06"
    end.push.apply(end, u16(0));                  // disk number
    end.push.apply(end, u16(0));                  // disk with central directory
    end.push.apply(end, u16(files.length));        // entries on this disk
    end.push.apply(end, u16(files.length));        // total entries
    end.push.apply(end, u32(centralSize));
    end.push.apply(end, u32(centralOffset));
    end.push.apply(end, u16(0));                  // comment length

    var all = parts.concat(central, [new Uint8Array(end)]);
    return new Blob(all, { type: 'application/zip' });
  }

  global.SPZip = { createZip: createZip, crc32: crc32 };
})(typeof window !== 'undefined' ? window : this);
