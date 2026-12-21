// Local signalling server for tests: node scripts/peer-server.mjs
import { PeerServer } from 'peer';
PeerServer({ port: Number(process.env.PEER_PORT || 9000), host: '127.0.0.1', path: '/tgos' }, () => console.log('peer server ready'));
