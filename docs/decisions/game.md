# Game

- **Rules (default taken 2026-12-27, J to confirm).** Three-handed, single 48-card deck, 15 each and a 3-card kitty. House-style cutthroat: everyone melds and scores, first to 1000 (500 and 1500 offered). The alternative is classic Auction Pinochle, where only the bidder melds.
- **Where the values come from.** A web search supported the deal, bids in tens, two passes ending the auction, 250 trick points a hand, and buried counters going to the bidder. Meld values, must-beat rules, and "no trick, no meld" are from general knowledge: the reference sites were blocked, so they were not checked against a published source. House rules differ. All values sit in `RULES` in `src/engine.mjs`.
- **Minimum bid 200.** In self-play the winning bid is usually near 260 and made about four times in five. If nobody bids, the dealer plays for the minimum.
- **The bidder names trump, then buries, then melds.** So a buried card can never be in a meld.
- **Computer players can't cheat.** `decide()` gets `viewFor()`, which holds no hidden cards. It deals the unseen cards many ways, plays each out and takes the best average.
- **Hiding hands.** With two or more people, a hand shows only after its owner taps "show my cards". With one person it is always up.
- **Look.** Block Drop's colours, matte plastic and sheets (`leftbrain847/block_drop`), with one muted tone per suit so tight hands read at a glance.
- **Offline (J, 2026-12-27).** One file with nothing to fetch, plus an installable build (`dist/site/`). Installing needs https hosting, which is J's call.
