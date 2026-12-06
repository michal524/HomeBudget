import assert from 'node:assert/strict';
// Independent ZIP local-record reader, validating checksum and the central directory.
export function readStoredZip(input){
 const buf=Buffer.from(input),out={};let offset=0;
 function crc32(bytes){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
 while(buf.readUInt32LE(offset)===0x04034b50){
  assert.equal(buf.readUInt16LE(offset+8),0);
  const size=buf.readUInt32LE(offset+18),nameLength=buf.readUInt16LE(offset+26),extra=buf.readUInt16LE(offset+28);
  const name=buf.subarray(offset+30,offset+30+nameLength).toString('utf8');
  const start=offset+30+nameLength+extra,bytes=buf.subarray(start,start+size);
  assert.equal(crc32(bytes),buf.readUInt32LE(offset+14));out[name]=bytes.toString('utf8');offset=start+size;
 }
 assert.equal(buf.readUInt32LE(offset),0x02014b50);
 assert.equal(buf.readUInt32LE(buf.length-22),0x06054b50);
 assert.equal(buf.readUInt32LE(buf.length-6),offset);
 assert.equal(buf.readUInt16LE(buf.length-12),Object.keys(out).length);
 return out;
}
