// Run against Vite on port 3000. Own a disposable Market process and database.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const paris = process.argv.includes('--paris');
const geo = paris || process.argv.includes('--geo');
const dir = await mkdtemp(join(tmpdir(), 'int01-'));
let market, browser, rider, driver;
async function start() {
  market = spawn('target/debug/int01', [], {env: {...process.env, INT01_DB: join(dir, 'state'), HUBER_CITY: paris ? 'paris' : 'lancaster'}});
  const [line] = await once(market.stderr, 'data');
  assert.match(String(line), /Local synthetic Market/);
}
async function stop() {
  if (market?.exitCode === null && !market.signalCode) {
    const exit = once(market, 'exit');
    market.kill('SIGKILL');
    await exit;
  }
}
async function page(actor) {
  const p = await browser.newPage({viewport: {width:390,height:844}});
  p.setDefaultTimeout(15000);
  p.on('pageerror', e => console.error(e.message));
  await p.route('https://**', route => route.abort());
  await p.goto('http://127.0.0.1:3000/?' + (geo ? 'geo01=' : 'int01=') + actor);
  return p;
}
const see = (p, text) => p.getByText(text, {exact:true}).first().waitFor();
const both = text => Promise.all([see(driver,text),see(rider,text)]);
const click = (p, name) => p.getByRole('button', {name,exact:true}).click();

try {
  await start();
  browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  // A named mode with an unknown actor stops. It must never render the simulation.
  const unknown = await page(9);
  await unknown.getByRole('alert').waitFor();
  assert.equal(await unknown.getByRole('navigation').count(), 0);
  await unknown.close();
  driver = await page(geo ? 4 : 1);
  rider = await page(2);
  if (geo) await see(rider, 'No drivers available');
  await driver.getByRole('switch', {name:'Go Online'}).click();
  if (paris) await rider.getByRole('option', {name:'Eiffel Tower'}).first().waitFor({state:'attached'});
  await rider.getByLabel('Pickup',{exact:true}).selectOption(paris ? 'par-gare-du-nord' : 'lan-station');
  await rider.getByLabel('Destination',{exact:true}).selectOption(paris ? 'par-eiffel' : 'lan-uni');
  await see(rider,paris ? '€12.95' : '£12.95');
  if (geo) {
    const one = await page(1);
    const five = await page(5);
    for (const p of [one, five]) await p.getByRole('switch', {name:'Go Online'}).click();
    const candidate = id => rider.getByRole('radio', {name: new RegExp('Driver ' + id + ' ·')});
    await candidate(5).waitFor();
    await candidate(1).waitFor();
    assert.equal(await rider.getByRole('radio').count(), 3);
    assert.ok(await candidate(4).isChecked());
    await candidate(5).check();
    await click(rider, 'Request ride');
    await see(five, 'Incoming offer');
    assert.equal(await one.getByText('Incoming offer').count(), 0);
    await click(five, 'Decline');
    await see(rider, 'Declined');
    await five.getByRole('switch', {name:'Go Offline'}).click();
    await candidate(5).waitFor({state:'detached'});
    await candidate(4).check();
    console.log('PASS three drivers, ranked station pickup, selected 5, declined, reassigned 4');
  }
  let lost = false;
  await rider.route('**/v1/command', async route => {
    await route.fetch();
    lost = true;
    await route.abort();
  }, {times:1});
  await click(rider,'Request ride');
  await see(driver,'Incoming offer');
  assert.ok(lost);
  await see(rider,'Waiting for driver');
  await click(driver,'Accept');
  await both('Reservation pending');
  await stop();
  await both('Market offline · Last known state');
  await new Promise(resolve => setTimeout(resolve,5100));
  await both('Reservation pending');
  await start();
  await both('Booking confirmed');
  await Promise.all([driver.reload(),rider.reload()]);
  await both('Booking confirmed');
  const ride = await rider.getByText(/^Ride #/).first().innerText();
  assert.equal(await driver.getByText(/^Ride #/).innerText(),ride);
  if (geo) assert.match(ride,/Driver 4$/);
  assert.equal(await driver.getByRole('button',{name:'Confirm'}).count(),0);
  await stop();
  await both('Market offline · Last known state');
  await click(driver,'Drive to pickup');
  await click(driver,'Mark arrived');
  await driver.reload();
  await see(driver,'Queued · Approach → Arrive');
  await start();
  await both('Driver arrived');
  await click(rider,'Verify synthetic pickup');
  await click(driver,'Start journey');
  await click(driver,'Reach halfway point');
  await click(driver,'Report completion');
  await both('Awaiting passenger acknowledgement');
  await click(rider,'Acknowledge completion');
  await both('Completed · Unpaid');
  assert.equal(await rider.getByText(/^Ride #/).count(),geo ? 2 : 1);
  // The newest outcome comes first, above the booking form, whatever its random request ID.
  assert.equal(await rider.getByText(/^Ride #/).first().innerText(),ride);
  const top = async loc => (await loc.boundingBox()).y;
  assert.ok(await top(rider.getByText('Completed · Unpaid',{exact:true})) < await top(rider.getByText('Plan your ride',{exact:true})));
  console.log('PASS lost reply, pending outage, restart, refresh, offline outbox, completed unpaid');
} catch (error) {
  for (const p of [driver,rider]) if (p) console.error(await p.locator('body').innerText());
  throw error;
} finally {
  await browser?.close();
  await stop();
  await rm(dir,{recursive:true,force:true});
}
