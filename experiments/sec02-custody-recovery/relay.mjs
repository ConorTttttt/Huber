// Joins containers on different hosts without changing the application. It copies bytes and holds
// no key, so TLS still runs end to end between the participant, the Market and the witness.
//   node relay.mjs <listen port> <target host> <target port>
import { connect, createServer } from 'node:net';
const [port, host, target] = process.argv.slice(2);
createServer(inward => {
  const outward = connect(Number(target), host);
  const end = () => { inward.destroy(); outward.destroy(); };
  for (const s of [inward, outward]) s.on('error', end).on('close', end);
  inward.pipe(outward).pipe(inward);
}).listen(Number(port), '0.0.0.0', () => console.log('relay ready'));
