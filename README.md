# Monopoly Tracker

A convenient dashboard for Monopoly nights. Instead of shuffling paper money, everyone's cash, properties, houses, mortgages, and the Free Parking pot live in one browser tab (saved in your browser so you can come back to ongoing games), and the site works out rent for you. Live at **[monopolytracker.com](https://www.monopolytracker.com)**.

![A four-player game in progress: player cards with cash balances and owned properties, the bank's property strip, dice, center pot, and rent calculator](docs/screenshot.png)

## Features

- **Players and cash:** add, remove, and drag to reorder players. Quick +/- buttons for every bill size, custom amounts, and a Pass GO box with everyone's name on it. Each card shows the player's total assets and lists their properties by value, with mortgaged ones in red.
- **Buying property:** drag a property chip from the bank strip onto a player. Owned chips are dimmed so they can't be bought twice, and a player who can't cover the price is shown how to raise it.
- **Rent calculator:** pick who landed where and the rent is computed from the full US rule set: doubled rent on an unimproved full set, 1-4 houses or a hotel, railroads by count owned, and utilities from the dice roll. Mortgaged properties collect nothing, but still count toward the rent on the others in their group.
- **Houses and hotels:** build or sell one at a time (sales refund 50%) or add a house across a whole color set. Building always needs the full set with none of it mortgaged. Every house in a set has to be sold before any of it is mortgaged. The even-build rule covers building and selling. It is on by default and can be turned off under Game Rules. The bank runs out at 32 houses and 12 hotels, and you can change both numbers there.
- **Mortgages:** mortgage for 50% of the price, lift for 110%. Blocked while buildings are standing.
- **Trades:** swap properties plus optional cash in either direction.
- **Center pot:** a "Pay to center" toggle sends taxes and fees into a Free Parking pot. Drag the pot chip onto a player to pay it out.
- **Dice, history, undo/redo:** an animated two-dice roller, plus a typed transaction log that undo and redo replay.
- **Saves:** the current game autosaves on every change. Named saves keep the five most recent games.
- **Phones:** players on the same Wi-Fi scan a code to see their own cash and properties, ask each other for rent, pay it, pay other players or the center pot, and mortgage. There's a leaderboard, a gallery of every property, and a jail window. Buying or selling houses and lifting a mortgage are requests the banker approves. The banker's browser runs the game and applies every change. See [Phones](#phones).
- **Going out:** rent is paid in full or not at all. A player who is short sees what to mortgage or sell, already picked for them: single properties first, houses last. They can change the picks. If that still can't cover it they're out, and the player they owe gets everything. For each mortgaged property, the new owner lifts it now or pays the bank 10% to keep it mortgaged. Bills from the bank or center pot work the same way, except that the properties go back to the bank.
- **Screens stay on:** the laptop and any phones that joined don't go to sleep during a game, as long as the site is the page in view. It starts with the second player and stops when one is left. The browser can refuse, for example on a low battery, and then the screen sleeps as usual. It needs `https` or `localhost`, so phones on `npm run dev:phones` don't get it.
- **Dark mode:** follows your system the first time, with a button at the end of the toolbar to switch (under Game Rules in the narrow-screen menu).
- **Mobile layout:** below 768px the toolbar folds into a "Game controls" menu so it works on a phone at the table.

## How it's built

| Part | Tools |
|---|---|
| UI | React 19 + TypeScript, styled with Tailwind CSS |
| Build | Vite 7 |
| Storage | [Dexie](https://dexie.org) (IndexedDB) for named saves, `localStorage` for the autosave |
| Hosting | Vercel, deployed on every push to `main`, with Vercel Analytics |

Vercel Analytics counts visits to the banker's page. It's given the site's address and nothing after it, so never a code, and phones don't load it. `monopoly-tracker/vercel.json` sets the security headers, including which servers the page may talk to. If you host it with your own `VITE_SIGNAL_URL`, add that server to `connect-src` there.

There's no backend: all game state stays in the banker's browser, so nobody needs an account. Unless you open it to phones, the game never leaves the device.

## Phones

The top bar has a switch: the laptop icon is **Laptop only** (how every session starts) and the group of phones is **Phones**. Pick Phones and show each player their code. Click it again to bring the codes back. The banker's tab has to stay open.

- **How they connect:** WebRTC, straight between the phone and the banker's browser. A PeerServer introduces them (the free public one at `0.peerjs.com` by default, or your own through `VITE_SIGNAL_URL`). It sees each device's public IP address, like any site you visit, and encrypted messages it can't read.
- **Same Wi-Fi:** no STUN or TURN servers are used, and both ends throw away any address that isn't local, so there's no route in from outside. A VPN that joins two networks can still count as local. Some guest and campus networks stop devices from reaching each other, and then phones can't join.
- **Who can do what:** each code belongs to one player. Phones only send requests. The banker's browser checks who sent it and works out the amount itself. Each player can send ten requests at once and then one a second. Any beyond that are dropped, so a tampered phone can't swamp the banker.
- **Codes work once:** the first phone to use a code gets a private pass, which it uses to reconnect, and the banker's screen moves on to a fresh code. A photo of a used code is worthless. Scanning the current one moves that player to a new phone.
- **What's kept:** nothing. Codes and passes live in the banker's tab and are gone when it closes, refreshes, starts a new game or goes back to Laptop only. A phone that reloads scans again. The banker's autosave and named saves work as before and hold no codes.
- **Leaderboard:** the chip around a player's name shows their rank by net worth: cash, properties at their price (half if mortgaged) and buildings at cost. Tap it for everyone's, and tap a player for their properties. It updates as money and properties move, and the arrows show who just went up or down. This means every phone can see what everyone has.
- **Board:** every property, who owns it, and which are left to buy.
- **Paying:** "Pay Players/Center" pays the center pot, or the same amount to each player picked, with "All" to pick everyone. Taxes and the usual cards are one tap. The banker gets a notification and hands out the pot.
- **Jail:** a player says they're in jail and the window stays until they're out: doubles, $50 to the center pot, or a card. The third turn without doubles costs the $50. Closing the window tucks it behind the "In jail" button, since they can still collect rent. To play without that, turn off "Collect rent while in jail" under Game Rules: nobody then pays rent to a player in jail, and the banker gets a Jail button on each player. The banker can always mark someone as out.
- **Money and history:** a chip drops down whenever a player's money changes. Tapping the balance shows a player their own transactions. The banker's History has everyone's.
- **Houses and lifting a mortgage** are requests. They show up on the banker's screen to approve or decline. A full color set is one card on the phone: tap its header to buy or sell houses, or a property to see its rents. The even-build switch under Game Rules applies to phones too: with it off, players pick which property each house goes on.
- **Trades** go through the banker.

To try it from your computer, run `npm run dev:phones` and open the `localhost` address it prints. The codes then point phones at your computer over the Wi-Fi.

## Run it locally

```bash
cd monopoly-tracker
npm install
npm run dev
```

`npm test` checks the rules and the phone messages. `npm run build` type-checks and produces a static build in `monopoly-tracker/dist/`.

## Project layout

```
monopoly-tracker/
  src/MonopolyCashTracker.tsx   # the banker's view: player cards, panels, history
  src/game/rules.ts             # board data and every rule, shared by both views
  src/game/table.ts             # what a phone may ask for, and open requests
  src/phone/                    # the phone view, and the banker's Phones panel
  src/keepAwake.ts              # keeps the screen on during a game, in both views
  src/net/                      # the connection: codes, encryption, local-only check
  src/db.ts                     # Dexie database for saved games
  src/main.tsx                  # entry point
```
