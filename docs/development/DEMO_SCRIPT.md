# Paris demo script

A guided demo on one computer, for a general audience. Allow about 10 minutes. The landmarks are real, but all people and rides are synthetic. No payment is taken.

## Set up (15 minutes before)

Install the [README](../../README.md#quick-start) tools first. The first Rust build can take several minutes, so do it the day before.

From the repository root on macOS or Linux, start the booking service in Paris with a fresh database:

```sh
mkdir -p target
export HUBER_CITY=paris
export INT01_DB="$PWD/target/demo-$(date +%s).sqlite"
cargo run --locked -p int01
```

If you leave out `HUBER_CITY`, the same demo runs in Lancaster with prices in pounds.

In a second terminal, start the app:

```sh
bun install --frozen-lockfile
bunx vite --host 127.0.0.1 --port 3000 --strictPort
```

Open four separate browser **windows**, not tabs, each about as wide as a phone:

| Window | Link |
|---|---|
| Rider | http://127.0.0.1:3000/?geo01=2 |
| Driver 1, Louvre Museum | http://127.0.0.1:3000/?geo01=1 |
| Driver 4, Gare du Nord | http://127.0.0.1:3000/?geo01=4 |
| Driver 5, Eiffel Tower | http://127.0.0.1:3000/?geo01=5 |

Keep all four visible, side by side. Browsers slow down hidden windows, and a driver that stops checking in drops off the list. Every window should say **Local Market connected** and **Paris Co-op**.

Rehearse once. For an empty ride list afterwards, stop the booking service with Ctrl-C and run the `export INT01_DB` and `cargo run` lines again. Reload all four windows. The street map needs internet. Without it, the route and cars appear on a plain background.

## The demo

Offers expire after about 90 seconds, so talk before you click **Request ride**.

| Do | Say |
|---|---|
| Show the four windows. | "This is one rider and three drivers in Paris. The landmarks are real. The people, the co-op and the rides are made up, but the booking service is really running." |
| Rider: choose **Gare du Nord** to the **Eiffel Tower**. | "No drivers are online, so the rider can't book." |
| Switch on Drivers 1, 4 and 5. | "As drivers come online, the rider sees them, nearest first. The distances are straight lines, not road routes." |
| Rider: choose **Driver 5**, then **Request ride**. | "The rider chooses the driver. Only that driver gets the offer." |
| Driver 5: **Decline**. | "Drivers are free to say no. The rider sees that straight away and can choose again." |
| Rider: scroll down, choose **Driver 4**, then **Request ride**. Driver 4: **Accept**. | "Accepting isn't the end. The booking service checks that both are still free, then confirms. That stops double booking." |
| Driver 4: **Drive to pickup**, then **Mark arrived**. | "Both screens follow the same ride." |
| Rider: **Verify synthetic pickup**. | "The rider confirms they're in the right car. Here it's a stand-in for a real check." |
| Driver 4: **Start journey**, then **Reach halfway point**. | "I'm moving the car by hand. There's no live GPS yet." |
| Driver 4: **Report completion**. Rider: **Acknowledge completion**. | "Both sides agree that the ride is finished." |
| Point to **Completed · Unpaid**. | "It says unpaid because no money moved. Huber doesn't treat a finished ride as a paid one." |

### Optional: pull the plug

Do this after a booking is confirmed and before **Drive to pickup**.

1. Stop the booking service with Ctrl-C. Both windows say **Market offline · Last known state**.
2. Driver 4: click **Drive to pickup**, then **Mark arrived**. The steps are queued.
3. In the same terminal, run only `cargo run --locked -p int01`. Don't repeat the `export INT01_DB` line, because that would start an empty database. The queued steps go through and both windows catch up.

Say: "A confirmed ride survives an outage. New bookings can't be made while the service is down."

## If something goes wrong

- **No drivers listed:** check that the driver windows are visible and switched on.
- **Offer expired:** request again.
- **Market offline:** run `cargo run --locked -p int01` again in its terminal.
- **Anything else:** use the simulation below. It needs only the app, not the booking service.

### Fallback: simulation

Open http://127.0.0.1:3000/ in one window at least 1,100 pixels wide and 900 high. This runs entirely in the browser with scripted drivers, so don't describe it as real booking. **It's set in Lancaster, not Paris, with prices in pounds.**

1. Rider: choose **Lancaster University**, then **Confirm Quick Match**. A driver is found within a few seconds.
2. Click **Sim**, then **Start trip**. Click **Sim** again, then **Arrive & settle**. The receipt is marked as simulated.
3. Click **Skip**, then **Driver Mode** in the side panel. Go online, and a request arrives within a few seconds. Click **Accept ride**, **Simulate PIN check & start**, then **Complete trip & issue RAVE**.

## Likely questions

- **Is it live?** No. It's a development alpha with made-up data on one computer.
- **Where's Holochain?** Not in this demo. A separate mode has the rider and driver sign the ride agreement with Holochain. It needs a Linux machine and more setup. See the [INT-02 guide](INT02_IMPLEMENTATION.md).
- **What's missing before real rides?** Live GPS, road routes and arrival times, payments, phone apps, and legal, insurance and safety work. See [release readiness](RELEASE_READINESS.md).
- **How is the fare set?** This demo uses one fixed fare of €12.95, whatever the route. It isn't based on Paris taxi prices.

Don't claim that Huber is live, takes payments, is fully decentralised or has been security audited.
