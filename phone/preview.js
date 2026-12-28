/**
 * Tries the published site's phone route without publishing anything:
 *
 *   node phone/preview.js
 *
 * Runs phone/rooms.js here, gives it a temporary public address and opens the game there.
 * Game window and phones both arrive over the internet, as they would on the real site.
 */
'use strict';

const { createRooms } = require('./rooms.js');
const { listen, openBrowser } = require('./relay.js');
const { startTunnel } = require('./tunnel.js');

// Plain ASCII: the Windows console garbles Turkish letters
async function main() {
  const { server } = createRooms({ behindCloudflare: true });
  const port = await listen(server, 8792);
  console.log('Gecici adres aciliyor, birkac dakika surebilir. Oyun kendiliginden acilacak...');
  const tunnel = await startTunnel(port, { log: console.log, onExit: () => console.log('Adres kapandi. Bu pencereyi kapatip yeniden ac.') });
  const url = `${tunnel.url}/?mode=booth&lang=tr`;
  console.log(`\nOyun: ${url}\nTELEFONLA OYNA dugmesine bas, kodu okut.\nOynarken bu pencere acik kalsin. Ctrl+C kapatir.`);
  openBrowser(url);
}

main().catch((error) => {
  console.error(`Acilamadi: ${error.message}`);
  process.exit(1);
});
