/**
 * Changelog Modal
 * Displays version history and updates
 */

export const CHANGELOG = [
    {
        date: '2027-01-01',
        entries: [
            { type: '✨', text: 'Ecosystem Activity now follows 71 apps instead of 23. New in the list: Aleatory, TezCity, bootloader:, drop.art, Art Collect, hic et nunc, Teia Cafe, hack.tez, TezTowers, TezInvaders and many more, each with its history.' },
            { type: '🔧', text: 'Objkt’s count now includes its current main market, which had been left out. Its weekly users were far too low before.' },
            { type: '⚡', text: 'The Staking room shows its headline figures much sooner on a first visit.' },
            { type: '✨', text: 'L1 Governance says in one line how the stage before this one ended. Tap it for that stage’s full record.' },
            { type: '✨', text: 'Every Tezos upgrade round is now in one list under All proposals, with the ones that failed. Open a round to see its proposals and stages, and open any stage for who backed or voted for what.' },
            { type: '✨', text: 'Beside each baker’s vote is how often they usually vote. Tap a baker’s name for their whole governance record.' },
            { type: '✨', text: 'L1 Governance now opens with turnout in one line, such as “62 of 187 bakers · 33.9% of power”, in every stage and every past vote.' },
            { type: '✨', text: 'The largest bakers who have not taken part are named right below it. Tap them for the full list, in proposal rounds too.' },
            { type: '✨', text: 'Yes, No and Pass show how many bakers chose each, beside the tez behind them.' },
            { type: '✨', text: 'Proposal rounds show what your baker backs. If you saved a wallet that delegates, Governance now finds its baker instead of saying it cannot vote.' }
        ]
    },
    {
        date: '2026-12-31',
        entries: [
            { type: '✨', text: 'Your Tezos 2026: paste an address at /2026/ and get a card of your year, with what you earned, the cycles you baked or delegated, the votes cast and your best month. Share it as a picture.' },
            { type: '🎨', text: 'Every preview picture is redrawn in the style of the front page, with one large answer for each room, protocol and widget. A shared link now shows something you can read at a glance.' },
            { type: '🎨', text: 'Every room is rebuilt to be calm and quick to read. Each one opens with a plain answer and a few large figures, then one main view. Repeated numbers are gone, long lists start short, and the detail is still there in rows you can open. Most rooms are less than half as long on a phone.' },
            { type: '🎨', text: 'My Tezos follows the same layout, with your balance, baker and rewards first and the rest folded away.' },
            { type: '✨', text: 'Underlined figures explain themselves when you point at them, tab to them or tap them.' },
            { type: '🔧', text: 'Room names, tabs and labels use everyday words instead of insider terms.' },
            { type: '🔧', text: 'A figure that arrives late, or a refresh that fails, is now marked without moving the page.' },
            { type: '🔧', text: 'Shared pictures of your rewards and of History have clean margins and no longer include page links.' }
        ]
    },
    {
        date: '2026-12-29',
        entries: [
            { type: '🔧', text: 'Rooms open after an update even if a tab was left open. Some returning visitors were given new files beside old ones, and Governance said it could not open until they cleared their browser cache.' }
        ]
    },
    {
        date: '2026-12-28',
        entries: [
            { type: '🔧', text: 'Tezos X Governance follows the sequencer voting contract that Tezos X itself uses. The site had listed an unused copy, so it could have missed the next sequencer vote. No past votes were affected.' },
            { type: '🔧', text: 'Precious Metals and Uranium keep their title in place as data arrives. The label beside it now always counts degraded sources; each one is named under Sources & refresh.' },
            { type: '🔧', text: 'Tezos Maxis careers keep updating when a baker votes during a data refresh, instead of waiting for the next one.' }
        ]
    },
    {
        date: '2026-12-27',
        entries: [
            { type: '✨', text: 'Not getting rewards? Paste an address in the Staking Chamber and get one plain reason: no baker, an inactive or full baker, an exchange, an unstake in progress, or rewards already added inside your stake.' },
            { type: '✨', text: 'Unstake timeline in the Staking Chamber: see each request go from requested to frozen, ready and finalized, with the unlock time. It also warns that changing baker unstakes everything for about 4 days.' },
            { type: '✨', text: 'What would I earn? Enter a balance in the Staking Chamber to compare staked and delegated rewards across every baker, and see how each baker’s staking edge has changed over time.' },
            { type: '✨', text: 'Upgrade readiness board in the Baker Directory: see which bakers already run the Octez version the next protocol upgrade needs. If an upgrade is certain and your baker is behind, My Tezos tells you.' },
            { type: '✨', text: 'Plain explanations for the proposals bakers are deciding on, starting with post-quantum accounts: what it changes for you, what people question, and where to read more. Find them in Tezos L1 Governance.' }
        ]
    },
    {
        date: '2026-12-26',
        entries: [
            { type: '🔧', text: 'Lifetime Rewards counts past staking rewards after a wallet has unstaked, where it showed only the delegation estimate. The card states the two parts separately.' }
        ]
    },
    {
        date: '2026-12-25',
        entries: [
            { type: '⚡', text: 'Links to My Tezos show the room at once, already in its finished shape, with your saved account or the start screen, instead of an opening message.' },
            { type: '🔧', text: 'Chamber titles stay put on a desktop when their data arrives. Status labels keep the width of their longest wording.' },
            { type: '🔧', text: 'Precious Metals and Critical Minerals no longer list Metals.io and VNX pages as failing. Those sites refuse automated requests, so their claims now show the date they were last read. The U.S. critical minerals list comes from the Federal Register\'s official service.' },
            { type: '🌐', text: 'Every Chamber and protocol page now carries its own written summary, which search engines and browsers without JavaScript can read. The Protocol Anthology lists all its protocols the same way.' },
            { type: '🎨', text: 'Each protocol page and each widget has its own link preview image, and preview images are described in words.' },
            { type: '⚡', text: 'The Staking room gives its 24-hour answer from the first reply instead of waiting for the complete tape. The Bakers and Governance guides hold their places while figures load.' },
            { type: '🔧', text: 'Tezos X Governance offers Retry only when a track could not be read. Notes on the comparison pages are easier to read, and Home downloads a few bytes instead of 47 KB to show the latest version.' },
            { type: '🎨', text: 'Small print is easier to read: nothing written on the site is set below 10px, where some labels were as small as 6px. Ledger Flow shows its four totals in full instead of cutting them short.' },
            { type: '⚡', text: 'The site downloads less: unused styles and duplicate code are gone, and Tezos Domains names for whale wallets now arrive in one request instead of one per address.' },
            { type: '⚡', text: 'Home loads My Tezos only for visitors who have saved an address, or when they reach for it. First visits download about a fifth less code.' },
            { type: '🎨', text: 'In the Clean theme, transaction names on the Tezos X card are dark green instead of pale green on white.' },
            { type: '✨', text: 'Rewards for taxes: My Tezos Transactions can save a year of staking rewards and baker payouts as a CSV, each with the price at the time in the currency you choose. It suggests which senders are your baker\'s payout wallets, and you confirm them.' },
            { type: '🔧', text: 'Rewards for taxes suggests a smart contract as a payout wallet only when its name says so. Steady sales through an app no longer look like baker payouts.' }
        ]
    },
    {
        date: '2026-12-24',
        entries: [
            { type: '📈', text: 'The Baker Report Card and its shared image now show an attestation trend: the rate for each of the last eight completed cycles, the overall rate and the lowest cycle. A cycle without data stays a gap.' },
            { type: '🌐', text: 'Network Health has a Decentralization at a glance strip: how many bakers could halt or finalize the chain, the top ten bakers\' share, baking power on the latest Octez, and how many public RPCs and indexers are up. Share all five on one card.' },
            { type: '❄️', text: 'On phones, Winter Valley snow lies flush along the top edge of the ticker, Live Blocks, Explore Tezos, The Handoff and the footer. The loose white band above Live Blocks is gone.' },
            { type: '🔧', text: 'Link previews on X and elsewhere can pick up the corrected Tezos Systems image, which names the live protocol. If the name cannot be confirmed, the preview leaves out the Protocol tile.' },
            { type: '🔧', text: 'Release Radar lists EVM Node 0.70, published December 23, which operators need before kernels at storage version 72 or higher. It is a node release, not a Tezos X launch.' },
            { type: '🔧', text: 'On phones, the button that hides Live Blocks sits in its title row beside Setup. It had been lying, unseen, over the Chain Health bars, so a tap on them could hide the whole card.' },
            { type: '🔧', text: 'Precious Metals has monthly prices through November again, after two months stuck on August. If the monthly average ever falls behind, the room leads with the current gold quote.' },
            { type: '⚡', text: 'Links straight to a Chamber show that room at once, already in its finished shape, instead of an opening message. Explore Tezos no longer jumps while it loads on a phone.' },
            { type: '🔧', text: 'Closing Ecosystem Activity, Capital, Critical Minerals, Uranium or Precious Metals with Escape puts keyboard focus back on the card you opened it from. A card also keeps its focus while its data loads.' }
        ]
    },
    {
        date: '2026-12-23',
        entries: [
            { type: '🗳️', text: 'Live L1 and L2 votes now glow beside the protocol name instead of dropping a bar into the page. Each ring fills as its voting window runs out; open it for support levels, your baker\'s vote and reminders. On phones the two sit centred as a pair. Page content stays put when a vote appears.' },
            { type: '🎮', text: 'Play Higher or Lower in XTZ Market Watch. Trace seven real price charts, pick the next three-day move and double one round. Live cycle calls now wait for a fresh quote, and ties preserve your streak.' },
            { type: '❄️', text: 'The Valley is a Snowy Wonderland from December 1 through January 7, every year. Snow settles on the firs, the bench and your panels; the hamlet lights its windows and the great fir its garlands. The same live data still moves the scene: on-chain activity brings snow and aurora, staking lights the bulbs and the cycle carries the moon. The meadow returns by itself on January 8.' },
            { type: '🔧', text: 'The link preview for Tezos Systems names the live protocol, Ushuaia2, instead of saying "Current protocol".' },
            { type: '🔧', text: 'Share snapshot in Setup makes an image again, in every theme and down to the last row. Network Health cards share again too, and shared cards lose the grey slabs and frames that covered them.' },
            { type: '🎨', text: 'Winter Valley is redrawn: crisp peaks, open snow and firs at the edges, with solid rows and cards so nothing runs behind your text. Phone rows no longer crowd, and Ecosystem figures show in full.' },
            { type: '🔧', text: 'The price bar refreshes when its 30-minute quote expires. Offline retries return to the same page, keyboard focus stays in view in Chambers, and the widget builder offers manual copying when clipboard access is blocked.' },
            { type: '⚡', text: 'Live Blocks shows transfers and other activity as each block is ready. Gas and voting details fill in without moving the rows. Shortening the list drops queued requests for blocks you no longer see.' },
            { type: '🔧', text: 'Shared Ecosystem Activity cards show the whole wallet total, with its chart underneath. In dashboard snapshots, the winter snow reaches both ends of Live Blocks and the Chain Health bars stay separate.' },
            { type: '🎨', text: 'Chambers open in their finished shape. Every panel, tile and row is outlined while its data is on the way, then fills in place, on phones and desktops and when a link opens a particular view. Cards on Home and Chambers keep their height and tiles too.' },
            { type: '🔧', text: 'L1 Governance opens in the right shape at every stage of a vote, on a first visit too: a quiet window, one proposal, several, an open ballot, or the wait between ballots.' },
            { type: '🔧', text: 'Shared Chamber cards fit the whole card, sharper than before, with the date and link always in view. Cycle History images no longer print hidden panels over the charts, and lifetime rewards export from My Tezos works again. The L1 vote card shows every figure and stage in full.' },
            { type: '🔧', text: 'The Tezos Domains Chamber no longer shows an old .tez name for a moment before the featured one loads. Leaving any Chamber before it finishes opening no longer holds up Home.' },
            { type: '🗳️', text: 'Share L1 governance between votes, too. The Proposal card shows how each upgrade stands against the support it needs, Cooldown counts down to the Promotion vote, and Adoption to activation. Every card prints the date in UTC.' },
            { type: '🔧', text: 'The Capital card on the home page keeps its height when its XTZ price is more than an hour old.' },
            { type: '🔧', text: 'Shared Precious Metals, Critical Minerals and Uranium cards show the whole photo instead of one corner. A Chamber shared while it is still loading no longer prints placeholder figures.' },
            { type: '🔧', text: 'Those three shared photos are now whole on phones and other high-resolution screens too.' },
            { type: '🔧', text: 'The Protocol Anthology and Cycle History cards on the home page keep their height when you open the History topic.' },
            { type: '🔧', text: 'The Capital card keeps its height when the XTZ price is a last-good or unavailable reading.' },
            { type: '🎨', text: 'In the Clean theme, labels on Capital, LB Monitor, Whale Watch, Network Pulse, L2 Governance and My Tezos rewards are easy to read again, and the Precious Metals, Critical Minerals and Uranium headline figures show up. Shared images match.' },
            { type: '🎨', text: 'A small Explore Tezos label replaces the large card above the topics on the home page, so the first topic sits higher.' },
            { type: '🔧', text: 'The winter Valley moon no longer sits behind the governance vote signal on the narrowest phones.' }
        ]
    },
    {
        date: '2026-12-22',
        entries: [
            { type: '📊', text: 'Open Chambers now check for new data at different intervals. Changed numbers settle gently while your scroll position, filters and selection stay in place.' },
            { type: '🎨', text: 'Dropdowns in every Chamber and My Tezos share one arrow with room around it, instead of an arrow pressed against the edge.' },
            { type: '🎨', text: 'Chambers get a finer finish: your theme stays visible around each room, rooms glow in their own colour along a lit top edge, room marks are cut tiles, the close button is a round glass control, summaries read in your theme\'s reading face, status labels carry a matching colour, and tab underlines run edge to edge. Phone titles no longer crowd the close button, and the Staking loader now previews its tape.' },
            { type: '🎨', text: 'Room by room: the close button\'s band is frosted glass when you scroll, side-by-side panels no longer stretch into empty boxes, panels and the Continue exploring cards gain depth and a hover arrow in the room\'s colour, Tezos X tables line up with their headers, its phone tape shows each fee in full, mineral forms like BaSO₄ fit their tiles, History facts are no longer cut off, and Ledger Flow keeps the selected counterparty beside the list.' }
        ]
    },
    {
        date: '2026-12-21',
        entries: [
            { type: '🗳️', text: 'L1 Governance checks votes every 15 seconds while open. See the latest upvote at the top and expand older votes without a second scrollbar.' },
            { type: '🔔', text: 'Governance reminders appear only in browsers that support notifications. The RSS feed remains available.' }
        ]
    },
    {
        date: '2026-12-20',
        entries: [
            { type: '🗳️', text: 'Compare Tezos protocol proposals by voting power, see how close each is to Exploration and look up which proposals a baker supports.' },
            { type: '🔧', text: 'Verify historical voting totals, track delayed data across rooms and search Explore by topic or question.' },
            { type: '📊', text: 'Price alerts use the newest quote. Chart summaries include every observation in the range, and the Protocol widget separates upgrades from follow-ups.' },
            { type: '📱', text: 'Room controls and scan results are easier to reach on phones. Chapter briefs now skip repeated explanations.' }
        ]
    },
    {
        date: '2026-11-20',
        entries: [
            { type: '🔧', text: 'Release Radar confirms EVM Node 0.69 from its November 19 publication receipt: it aligns sequencer prevalidation with the kernel and is required before storage version 70+ kernels; full Tezos X launch remains unconfirmed' }
        ]
    },
    {
        date: '2026-11-18',
        entries: [
            { type: '🔧', text: 'Release Radar confirms EVM Node 0.68 from its November 10 publication receipt and corrects the Tezos X roadmap evidence to the ongoing H2 2026-H1 2027 rollout while keeping the full launch unconfirmed' }
        ]
    },
    {
        date: '2026-11-03',
        entries: [
            { type: '🔧', text: 'Release Radar rechecks its complete source evidence before expiry and requests early review when sources change, preserving last-good facts and the existing freshness limit' }
        ]
    },
    {
        date: '2026-11-02',
        entries: [
            { type: '🔧', text: 'Chamber controls keep visible keyboard focus, readable mobile tabs, and larger touch targets; widget controls expose their labels and selected states' },
            { type: '🎨', text: 'Improved Clean-theme contrast, Baker Signal stale values, Metals captions, and Maxis identity labels; HEN artwork remains visible with reduced motion' },
            { type: '✨', text: 'Search opens My Tezos tabs directly for phrases such as my portfolio, my story, baker signal, and my etherlink' },
            { type: '🔧', text: 'Local previews support the same address and .tez tab links as the live site' },
            { type: '✨', text: 'Link directly to any My Tezos tab with an address or .tez name followed by /overview, /signal, /portfolio, /transactions, /collection, /story, or /x' },
            { type: '🔧', text: 'Native Explorer offers an in-place retry after a failed read, with clear progress and keyboard focus preserved' },
            { type: '🎨', text: 'Balanced the homepage uptime display with smaller calendar numerals and a clearer, more prominent Zero outages line' },
            { type: '✨', text: 'Compact throughput estimates show extra contract calls or batched XTZ transfers, with a measured FA2 example and clear assumptions in the details' },
            { type: '🎨', text: 'The phone throughput strip keeps TPS, its gas indicator, and both capacity estimates on a single compact line' }
        ]
    },
    {
        date: '2026-10-30',
        entries: [
            { type: '🔧', text: 'History recovery now rechecks delivered data immediately, closing freshness incidents only after both generated data and stored history pass their checks' }
        ]
    },
    {
        date: '2026-10-29',
        entries: [
            { type: '🔒', text: 'Build and audit tools receive compatible security patches; the public dashboard stays framework-free' }
        ]
    },
    {
        date: '2026-10-28',
        entries: [
            { type: '🔧', text: 'Theme changes safely discard delayed animation callbacks after their transition ends' },
            { type: '🔧', text: 'My Tezos keeps the correct Etherlink account status when an older saved read finishes after you change account scope or inclusion' },
            { type: '✨', text: 'Live blocks gains a throughput rail: measured transactions per second beside a heat bar showing how much of the block gas limit those same blocks used, and the transactions per second that the current transaction mix would reach if blocks filled' },
            { type: '✨', text: 'The throughput ceiling is labelled as an estimate from the live transaction mix rather than a protocol maximum, and the reading refuses to appear until every block in its window has its own transaction, gas and timing receipt' }
        ]
    },
    {
        date: '2026-10-27',
        entries: [
            { type: '🔧', text: 'Scheduled data updates rebuild and revalidate when the site changes during collection, preventing conflicting pushes while preserving newer work and last-good data' }
        ]
    },
    {
        date: '2026-10-25',
        entries: [
            { type: '🔧', text: 'Critical Minerals refreshes xCo and xNi after Blockscout changed their metadata labels, preserving exact contract identities, raw source receipts, and last-good data on unexpected changes' }
        ]
    },
    {
        date: '2026-10-24',
        entries: [
            { type: '🔧', text: 'The header uptime metric spells out years, months, and days, with singular labels when needed' }
        ]
    },
    {
        date: '2026-10-22',
        entries: [
            { type: '🔧', text: 'Baker maintenance release checks now handle minute boundaries reliably while preserving strict return buffers and freshness limits' }
        ]
    },
    {
        date: '2026-10-20',
        entries: [
            { type: '🔧', text: 'Etherlink governance history now recovers temporary source outages with bounded retries while preserving complete last-good receipts and launcher previews' },
            { type: '🔧', text: 'Release Radar records the published Octez 25.3 release and a fresh source review; the broader Tezos X launch remains unconfirmed' },
            { type: '🔧', text: 'The header uptime metric shows years, months, and days again, using calendar month lengths and leap years' },
            { type: '🔧', text: 'Baker Signal recognizes an already-open maintenance gap immediately instead of restarting a two-to-three-minute wait on every refresh' }
        ]
    },
    {
        date: '2026-10-19',
        entries: [
            { type: '🔧', text: 'Community Funding retries temporary source outages within bounded limits and retains the original snapshot and preview clocks when recovery fails' }
        ]
    },
    {
        date: '2026-10-18',
        entries: [
            { type: '🔧', text: 'Milestones recover exact historical block timestamps through validated fallback sources and refresh before their freshness deadline' }
        ]
    },
    {
        date: '2026-10-14',
        entries: [
            { type: '🔧', text: 'Block and cycle milestones wait for exact on-chain timestamps, recover late receipts quietly, and preserve the New marker when receipt validity changes' },
            { type: '⚡', text: 'Valley reuses its static atmosphere and avoids repeated grass paint setup to keep the landscape smoother without changing its motion or detail' }
        ]
    },
    {
        date: '2026-10-13',
        entries: [
            { type: '🔧', text: 'The Liquidity Baking percentage sizes to its text so hover scaling stays clear of the vote tape; release checks explicitly verify the settled hover layout' }
        ]
    },
    {
        date: '2026-10-12',
        entries: [
            { type: '🔧', text: 'Section-help release checks compare settled button states so normal hover animation cannot cause a false layout-shift failure; real clicks and strict movement checks remain required' }
        ]
    },
    {
        date: '2026-10-11',
        entries: [
            { type: '🔧', text: 'Superseded freshness audits stop cleanly instead of running checks against an interrupted checkout; independent data checks and recovery evidence remain intact' }
        ]
    },
    {
        date: '2026-10-10',
        entries: [
            { type: '🔧', text: 'Automated release checks use a corrected browser driver to prevent scroll-induced misclicks, with a regression check that preserves normal page scrolling and real pointer testing' }
        ]
    },
    {
        date: '2026-10-08',
        entries: [
            { type: '🔧', text: 'Release checks retry temporary report-storage outages before failing, and daily maintenance reviews Release Radar evidence before it expires' },
            { type: '🔧', text: 'Release Radar keeps its close button visible and reachable on desktop and phones when opened and scrolled, while shared Chamber exits stay within their own rooms' }
        ]
    },
    {
        date: '2026-10-07',
        entries: [
            { type: '🔧', text: 'Browser checks settle pointer-triggered layout before clicking Chamber info controls and verify that opening their explanations keeps the page still' },
            { type: '⚡', text: 'Data refreshes avoid redundant scans after successful catch-up and give unavailable NFT sources a shared cooldown without multiplying requests' }
        ]
    },
    {
        date: '2026-10-06',
        entries: [
            { type: '🔧', text: 'Tezos X preserves Load more clicks that overlap a background refresh, while discarding queued work after an account or view change' },
            { type: '🔧', text: 'Live Head and Chain Health keep tab visibility catch-up motionless even when supplemental receipts arrive first, without adding a startup request' },
            { type: '⚡', text: 'Live Pulse shows confirmed signals immediately while optional briefing details finish loading' },
            { type: '🔧', text: 'Data delivery now catches up overdue history and retries temporary source outages with bounded recovery, while preserving last-good data and freshness alarms' },
            { type: '🔧', text: 'Browser checks retain first-failure evidence, isolate stalled tests with bounded waits, and verify settled loading states, complete transfer fixtures, and every intentionally failed refresh' }
        ]
    },
    {
        date: '2026-10-01',
        entries: [
            { type: '🔧', text: 'Release Radar has a fresh primary-source review and marks the Q3 Tezos X target as elapsed, while keeping the full launch unconfirmed and published operator release dates unchanged' }
        ]
    },
    {
        date: '2026-09-29',
        entries: [
            { type: '🔧', text: 'Market history uses a working CoinGecko source and preserves its observation time; Capital accepts complete exchange catalogs smaller than 100 rows after verifying the next page is empty' },
            { type: '🔧', text: 'Release Radar confirms EVM Node 0.67 from its September 29 publication receipt while keeping the full Tezos X launch unconfirmed' },
            { type: '🔧', text: 'Capital can refresh prices and exchange markets when optional order-book depth is unavailable, with missing depth kept explicit' }
        ]
    },
    {
        date: '2026-09-28',
        entries: [
            { type: '🔧', text: 'Release checks use supported artifact actions to preserve test diagnostics and shared nightly timings without deprecated-runtime warnings' },
            { type: '🔧', text: 'Release Radar has a renewed primary-source review before its evidence becomes overdue; operator releases and the unconfirmed full Tezos X launch remain distinct' }
        ]
    },
    {
        date: '2026-09-27',
        entries: [
            { type: '🔧', text: 'Community Funding distinguishes unavailable sources from zero results and labels retained or stale counts as the last successful check' },
            { type: '🔧', text: 'Maxis descriptions remain readable in Clean, long Chamber freshness labels fit on phones, and close buttons keep their position when the screen changes size' },
            { type: '🔧', text: 'Local previews handle parallel module requests reliably, while regression checks cover source failures, contrast, resizing, and the centred My Tezos page' },
            { type: '🔧', text: 'Release Radar has a fresh review of primary release, governance and deployment sources, with daily review guidance to keep its evidence current between audits' }
        ]
    },
    {
        date: '2026-09-26',
        entries: [
            { type: '🔧', text: 'Staking Chamber previews load the network staking ratio even when opened after the dashboard’s headline update' }
        ]
    },
    {
        date: '2026-09-25',
        entries: [
            { type: '🎨', text: 'Every Chamber now shares the Network Health frame: one room width, one close button position, and a header band that appears once you scroll' },
            { type: '🎨', text: 'Chamber headers follow one anatomy, and each room opens with a banner that answers its question in numbers before explaining the caveats' },
            { type: '🎨', text: 'Chamber tabs, stat tiles, tables and section titles share one style, with each room keeping its own accent colour; tabs stay on one scrolling row on phones' },
            { type: '🎨', text: 'Metals, Critical Minerals and Uranium show their figures on the first phone screen instead of a full-height illustrated poster' },
            { type: '🎨', text: 'Chambers use the active theme’s fonts and accent, and stay dark rooms under the light Clean theme' },
            { type: '🔧', text: 'My Tezos figures use ꜩ, status labels use colour dots instead of emoji, the Baker Signal next right uses a calmer card, and the standalone page is centred on wide screens' },
            { type: '🔧', text: 'Fixed the empty Tezos X account picker, a run-on reward sentence, spaced-out Cycle History labels, a dangling separator in Sources & refresh, and several small tap targets' },
            { type: '🔧', text: 'Release checks compare Chamber previews at the same instant so a changing freshness label cannot trigger a false mismatch' },
            { type: '🔧', text: 'Release Radar has a renewed primary-source review of current operator releases, governance and deployment records; the full Tezos X launch remains unconfirmed' }
        ]
    },
    {
        date: '2026-09-24',
        entries: [
            { type: '🔧', text: 'Historical network snapshots get extra catch-up opportunities when scheduled collection is delayed, while preserving their two-hour capture target and five-hour freshness alarm' }
        ]
    },
    {
        date: '2026-09-23',
        entries: [
            { type: '🔧', text: 'Release Radar has fresh primary-source receipts for EVM node 0.66 and current Tezos X governance and documentation, while keeping the full launch unconfirmed' },
            { type: '🔧', text: 'Release checks keep Chamber loading fixtures consistent as live transfers change and wait for tooltip controls to settle before testing clicks' }
        ]
    },
    {
        date: '2026-09-22',
        entries: [
            { type: '🔧', text: 'Nightly reliability checks balance their full repeated coverage using current test timings so slower checks can finish within the scheduled run' }
        ]
    },
    {
        date: '2026-09-19',
        entries: [
            { type: '🎨', text: 'After at least 24 seconds without a new confirmed block, chain stalls tint the Live Blocks pane red with a centered pause symbol and elapsed duration in seconds, minutes, hours, or days, while keeping the last confirmed blocks available to inspect' },
            { type: '🔧', text: 'Verified milestones appear even when another live signal renders first, and Precious Metals headlines keep whole words together on desktop and phones' },
            { type: '🔧', text: 'Baker Directory titles, search text and table headings remain legible in the Clean theme' },
            { type: '🔧', text: 'Uranium artwork disclosures remain separate from the introductory label on phones' },
            { type: '⚡', text: 'Removed duplicate styles and shared identical snapshot-validation helpers, preserving existing layouts and data integrity checks' },
            { type: '🔧', text: 'Live Tezos reads share Tez Capital’s EU and US RPC endpoints and recover through the other endpoint when one fails, while preserving historical data access' },
            { type: '🔧', text: 'Retrying unavailable baker history keeps its popover open while the request completes' },
            { type: '🔧', text: 'Live RPC reads reject lagging heads, and finality stays accurate when polls skip blocks or endpoints disagree' }
        ]
    },
    {
        date: '2026-09-18',
        entries: [
            { type: '⚡', text: 'Live updates spend less time checking header links and history controls, while late-loaded and replaced controls remain ready to use' },
            { type: '⚡', text: 'HEN feed styles load only when opened, and Network Health keeps its live clocks and finality without repainting hidden clock markup' },
            { type: '🎨', text: 'Removed the fire streak badge beneath the uptime display to keep the header aligned; streak notifications remain available' },
            { type: '🔧', text: 'Update & reload sits beside the expandable transmission and installs the newest available build in one action, without asking again for the build already loaded' }
        ]
    },
    {
        date: '2026-09-17',
        entries: [
            { type: '⚡', text: 'Theme backgrounds load only when their selected theme needs them, reducing startup downloads while preserving previews and animation behavior' },
            { type: '🎨', text: 'Social previews make 30-day changes easier to read with larger pills, while lossless image compression reduces their download size' },
            { type: '🔧', text: 'HEN restores its standalone header layout, recovers artwork promptly when a media host fails, and keeps saved collector details compact until opened' },
            { type: '⚡', text: 'Visible facts load first from top to bottom, opened Chambers take priority, and headline stats and Live Head appear before slower history finishes' }
        ]
    },
    {
        date: '2026-09-16',
        entries: [
            { type: '🔧', text: 'Recent baker changes preload only their confirmed membership; optional details wait for hover, focus, or opening so background work does not delay other live views' },
            { type: '🎨', text: 'The Baker set popup now shows opaque loading bubbles while its list, history changes, names, event times, size, and first-bake details are pending' },
            { type: '🎨', text: 'Pending text across My Tezos, Chambers, tools, previews, and widgets now shows opaque loading bubbles, with existing themed effects preserved and browser checks for loading and completion' },
            { type: '🔧', text: 'Release checks now measure desktop and phone startup with saved-wallet and cache states, preventing unreviewed growth in page downloads and elements' },
            { type: '🔧', text: 'Maintenance checks now recognize the site’s pages, widgets, and lazy-loaded features, making future unused-code cleanup safer' },
            { type: '⚡', text: 'Removed unused helpers and old welcome-screen styles; live time labels now preserve unchanged text while countdowns and freshness indicators keep updating' }
        ]
    },
    {
        date: '2026-09-15',
        entries: [
            { type: '⚡', text: 'Recent baker changes prepare after the main stats load and show confirmed rows before slower names, size badges, and baking-history details finish' },
            { type: '🔧', text: 'Live Head keeps each block’s inspector button in place as fresh gas and attestation details arrive' },
            { type: '✨', text: 'Community Funding now includes TTCrowd by TheTezos, with campaign previews, creator credits, original currencies, and clearly labeled contribution or treasury accounting' }
        ]
    },
    {
        date: '2026-09-14',
        entries: [
            { type: '✨', text: 'Baker Status now shows recent missed-attestation blocks, times, and power with direct receipts and remaining participation allowance' },
            { type: '🔧', text: 'My Tezos fills stable loading cards, keeps controls above growing receipt lists, and checks loading geometry and equal card heights in browser smoke tests' },
            { type: '🎨', text: 'Baking rights and maintenance timing now share a compact, aligned schedule with the next round-zero block highlighted' },
            { type: '🔧', text: 'Baker Status and Grade now reserve both card positions while loading and align their bottom edges when displayed side by side' },
            { type: '🎨', text: 'Baker Grade now sits beside Baker Status in its own card, with cycle participation evidence, an explained scoring scale, and the full shareable report' },
            { type: '🎨', text: 'Baker Signal restores compact status pills for the next baking right, Octez version, baker health, attestations, and DAL' },
            { type: '✨', text: 'Baker Signal highlights the next of three round-0 rights and finds buffered maintenance gaps across up to 100 assignments, with selectable outage lengths, current reward thresholds, and details that stay open during refresh' },
            { type: '✨', text: 'Community Funding brings TezTree campaigns and HackTez project support into one room, with project previews, prominent platform credits, direct support links, source timestamps, and campaign history' }
        ]
    },
    {
        date: '2026-09-13',
        entries: [
            { type: '🔧', text: 'Season Passport storage now uses lossless compression so refreshes fit their data limits while preserving every wallet, score, personal best, and earned badge' },
            { type: '🎨', text: 'My Tezos has a clearer Chamber layout, compact wallet navigation, grouped Baker Signal readings, and more space for history and artwork' },
            { type: '🔧', text: 'My Tezos keeps the last complete balance read clearly dated when updates fail, and unavailable collections no longer look like empty holdings' }
        ]
    },
    {
        date: '2026-09-12',
        entries: [
            { type: '🔧', text: 'Ecosystem refreshes use Etherlink’s public paginated API without requiring a key, respect rate limits, and preserve the last complete readings if a source fails' }
        ]
    },
    {
        date: '2026-09-10',
        entries: [
            { type: '🔧', text: 'Nightly wallet compatibility checks exclude test-environment noise while continuing to detect SDK loading failures' }
        ]
    },
    {
        date: '2026-09-08',
        entries: [
            { type: '🔧', text: 'Widgets keep their last successful readings through source failures, expose source time and retry, and refresh without moving readers' },
            { type: '🔧', text: 'Live data is checked before caching, missing values stay unavailable, and stalled requests release their network slots so later reads can recover' },
            { type: '⚡', text: 'Image capture and optional tools load when opened; large Chamber and Passport downloads preserve every source value in a smaller representation' },
            { type: '🔧', text: 'Release Radar now confirms Octez 25.2 and EVM node 0.65, corrects earlier Etherlink governance claims, and keeps the wider Tezos X rollout separate from deployed kernel infrastructure' },
            { type: '⚡', text: 'My Tezos styling and chart libraries load when needed, with styled drawer openings and retryable charts; shared HEN, map, landing, and loading styles now use checked minified outputs' },
            { type: '🎨', text: 'Block power pills and bars now share five severity colors, from Perfect green at 7,000 through lime, yellow, and orange to DIRE red at 4,700; vertical strips use five distinct heights and horizontal rails preserve exact quorum margins' },
            { type: '🔧', text: 'NFT Pulse now counts all indexed listing sales in its 24-hour window beyond the first 500, without delaying other signals; loading placeholders no longer highlight on hover' },
            { type: '🎨', text: 'The header now leads with total mainnet days above Zero outages, with larger theme-aware numbers and the same milestone and history actions on desktop and mobile' }
        ]
    },
    {
        date: '2026-09-04',
        entries: [
            { type: '⚡', text: 'My Tezos now reuses its startup preload instead of downloading the same module twice' },
            { type: '🔧', text: 'Slow network requests now stay shared until completion, search and contract catalogs recover after connection failures, and Chamber status changes keep nearby text still on phones' },
            { type: '⚡', text: 'Removed unused legacy renderers and overlapping widget refreshes while preserving source timestamps, cached data rules, and existing visual effects' },
            { type: '✨', text: 'Baker Signal now has its own My Tezos tab for live health, grade and report card, capacity, participation, governance, delegation guidance, 30-cycle baker history, and recent baker activity' },
            { type: '✨', text: 'Chain Health now tracks the last 25 blocks beside 1H Activity, with smoothly advancing health bars and mini pop-ups showing each block\'s missed bakers' },
            { type: '🎨', text: 'Activity and Chain Health stay the same compact height across desktop and mobile, with Activity first and larger invisible touch targets on phones' },
            { type: '🎨', text: 'Block health bars now paint their true margin immediately without a delayed refill flash, preserve it under reduced motion, and keep the signed number readable across themes; light-theme round, timing, and attestation colors have stronger contrast' },
            { type: '🔧', text: 'Live Pulse now reserves contested-round alerts for R2 and higher; R1 remains visible in block receipts without becoming breaking news' },
            { type: '✨', text: 'R1+ blocks now identify missed baking rounds individually: R0 for an R1 block, R0 and R1 for R2, with full baker links in the block inspector and explicit gaps when rights are unavailable' },
            { type: '✨', text: 'Live Blocks now has a narrow selector with a borderless, centered up/down chevron for 4 blocks (3 on mobile), 10, 15, 20, or a custom count with stacked +/− buttons, synchronized with Setup and saved on this device' },
            { type: '🎨', text: 'Chambers now use the full available height on tall screens; Chain Health lines use whole-pixel spacing and block health pills retain clean edges and centered labels on 1× displays' },
            { type: '🎨', text: '1H Activity and Chain Health now share single-line headings, with a bullet-separated count out of 25, two-digit numerator space, a centered divider, matching outer padding, and stacked narrow-screen controls with separate touch targets' },
            { type: '🎨', text: 'The header now forms a compact two-row masthead, keeping protocol beside the title whenever their measured row fits and wrapping it beneath only when space runs out; navigation stays on the right and mainnet age stays beside content-sized network metrics' },
            { type: '🔧', text: 'Live Pulse keeps its initial loading animation for at least 20 seconds before showing unavailable, including early source failures; successful reads still appear immediately' },
            { type: '🎨', text: 'Raw baker addresses now shorten in the middle when their Live Head column is constrained, keeping the tz prefix and last five characters visible and automatically expanding to the full address when space allows; aliases are unchanged' },
            { type: '🎨', text: 'Live Head health pills are about 20% shorter and show missing attestation power as a negative number (6,999 of 7,000 becomes −1; full attestation is 0), while retaining the quorum safety-margin fill and enough width for readable labels' },
            { type: '🎨', text: 'Live Head lower-line pills keep their colored text and filled backing but drop their outlines for a quieter surface; only the yellow missed-round pills retain an edge on that line, while health, Quiet/Gas, and controls remain unchanged' },
            { type: '🔧', text: 'Small screens now give the title and protocol launcher their own centered lines in every theme, while medium and wide layouts keep the protocol beside the title whenever that row fits' },
            { type: '🎨', text: 'My Tezos keeps all seven tabs visible on phones, gives balances and artwork more room, remembers each tab’s reading position, and opens wallet guidance only when needed' },
            { type: '🔧', text: 'Market, Whale Watch, and Ecosystem rooms use one reading scrollbar with a reachable close control, readable phone tabs, and remembered view positions; source disclosures stay open through quiet refreshes' },
            { type: '🎨', text: 'Chambers put live blocks, charts, searches, and views closer to the entrance; methodology expands on demand while every room keeps its artwork and source boundaries' }
        ]
    },
    {
        date: '2026-09-03',
        entries: [
            { type: '⚡', text: 'TezosCRP now downloads a smaller, lossless recognition archive with shared source records; every award, identity, historical category, and official link is preserved' },
            { type: '⚡', text: 'Maxis career downloads use compact JSON without changing governance records, source dates, integrity hashes, or frozen season results' }
        ]
    },
    {
        date: '2026-09-02',
        entries: [
            { type: '🎨', text: 'Chambers now open with plain-language summaries and source-bounded receipts; market rooms explain their units and coverage without changing their distinctive designs' },
            { type: '🔧', text: 'Chamber source-age labels now advance quietly while visible; cached visits and background updates do not replay row or value entrance effects' },
            { type: '⚡', text: 'Every Chamber direct link now starts its own room without booting the home dashboard; History and chart libraries load on chart intent, while themes, saved My Tezos state, and return navigation are preserved' },
            { type: '⚡', text: 'Direct links to Capital, Ecosystem Activity, Critical Minerals, Precious Metals, and Uranium now load only their own Chamber; the full dashboard starts when you leave or search' },
            { type: '⚡', text: 'TezosCRP opens directly into its Recognition Hall with a smaller standalone startup; dashboard features load when you choose to leave or search' },
            { type: '⚡', text: 'Startup now defers optional changelog, HEN, and Protocol Anthology work, while History shares matching requests without losing its source timestamps' },
            { type: '🎨', text: 'Capital, Ecosystem, Minerals, Metals, and Uranium now reveal section-shaped loading frames; Whale Watch shows its generated archive without waiting for the Live Tape' },
            { type: '⚡', text: 'Six data Chambers now open from verified saved snapshots while checking for updates, finish their first render in background tabs, and keep source dates and reading position intact' }
        ]
    },
    {
        date: '2026-08-28',
        entries: [
            { type: '🎨', text: 'Live Head can now show only blocks produced by or carrying activity from saved My Tezos addresses, keeps fixed compact and expanded geometry, and adds distinct L1 and L2 governance voting receipts' },
            { type: '✨', text: 'Live Head and Network Health now classify Tezos X rollup actions, DAL publications, Domains, delegation, token movement, originations, and uncatalogued contract calls, while evidence, protocol milestones, and baker changes remain visible above normal activity filters' }
        ]
    },
    {
        date: '2026-08-25',
        entries: [
            { type: '🎨', text: 'Live Head now latches a bold CHAIN STALLED alert until a newer block, opens complete linked block inspectors, and gives every gas, activity, and missed-attester pill Quiet\'s high-contrast backing across all 15 themes' },
            { type: '🎨', text: 'Live Head now spends measured spare row width on artwork titles, transfer totals and routes, and stake or unstake amounts while narrow rows keep compact category counts' },
            { type: '🎨', text: 'Live Head now holds the exact block stack still while a block inspector is being read, then applies one motionless catch-up after hover, focus, Escape, scroll, or click-away' }
        ]
    },
    {
        date: '2026-08-24',
        entries: [
            { type: '🎨', text: 'Live Head now turns recent blocks into concise Art, DeFi, gaming, bridge, Etherlink, staking, and transfer stories above a calm full-width search well, with material missed rights kept to one quiet line' },
            { type: '🎨', text: 'Live Pulse now flows above Chain Heartbeat directly on the site background without a competing lead beacon, with a concise age clock, a working in-place explainer, compact embedded visibility controls for both live bars, and full context on hover, tap, or keyboard focus' },
            { type: '🔧', text: 'Opening a Chamber topic now hydrates its rooms immediately even when the category begins below the viewport' },
            { type: '🎨', text: 'The header now keeps HEN tucked inside the corner gift tray instead of exposing a separate NFT Feed button' }
        ]
    },
    {
        date: '2026-08-23',
        entries: [
            { type: '🔧', text: 'TezosCRP now checks the official winner feed daily so newly announced recognition rounds reach the archive within roughly 24 hours' },
            { type: '🔧', text: 'TezosCRP refresh validation now follows each newly published award period instead of freezing the archive to June 2026 totals' }
        ]
    },
    {
        date: '2026-08-22',
        entries: [
            { type: '🎨', text: 'The Handoff now gathers its seven questions into a coordinated constellation: the current context becomes the center of gravity, related paths breathe closer, and compact themes keep calm readable typography' },
            { type: '🔧', text: 'Live Handoff emphasis now keeps every question target fixed, moves only a brief signal layer when fresh context arrives, settles completely, and leaves mobile footer controls clear of update notices' },
            { type: '✨', text: 'The Handoff now keeps seven large human questions at its center while six quieter satellites open Network Health, Capital, Tezos X, the Baker Directory, Maxis, and TezosCRP directly' }
        ]
    },
    {
        date: '2026-08-21',
        entries: [
            { type: '🎨', text: 'The Handoff is now a theme-native field of seven gently drifting human questions, clustered around What now? and quietly reweighted by the current page and strongest live signal while exact facts stay in the ticker and rooms' }
        ]
    },
    {
        date: '2026-08-18',
        entries: [
            { type: '🎨', text: 'Explore Tezos now leads with Ecosystem Activity open on phones and desktops, keeps every other topic neatly folded, and softly lights room counts as an invitation to explore' }
        ]
    },
    {
        date: '2026-08-17',
        entries: [
            { type: '✨', text: 'The bakers pill now shows three Newest Bakers by baking rights gained and three Closed Bakers by baking rights lost, with current size indicators for new bakers, exact one-year-prior size indicators for closed bakers, Tezos Domain or TzKT identities, and direct My Tezos and TzKT actions' },
            { type: '✨', text: 'Visit streaks now stay quiet on ordinary days and reveal rare master-number, repeating-digit, round-number, and annual landmarks as hidden signals' },
            { type: '🎨', text: 'Hidden visit signals now bloom through a theme-aware sigil, staggered digits, playful copy, reduced-motion-safe geometry, and a Share the signal keepsake' }
        ]
    },
    {
        date: '2026-08-15',
        entries: [
            { type: '🎨', text: 'Protocol Anthology is now an editorial field guide with a current-chapter cover, three learning lenses, era shelves, larger chapter cards, and a 60-second brief in every reader' },
            { type: '✨', text: 'Protocol Anthology is now a searchable newest-first library with a direct URL for every chapter, labeled link, native, image, and print sharing, source receipts, and previous or next reading' },
            { type: '🔧', text: 'Jakarta’s Toggle Vote chapter now records Ithaca’s one-third threshold, Jakarta’s reset to 50%, the official symmetry rationale, and the case against compounding the change' },
            { type: '🔧', text: 'Quiet background refresh now preserves scrollable ancestor panels as well as the refreshed surface, keeping nested readers fixed in place' },
            { type: '🔧', text: 'Protocol Anthology keeps its accessible Chamber name inside the mobile viewport while the visual field guide cover supplies the visible title' },
            { type: '✨', text: 'Every protocol chapter now has a clean share URL with chapter-specific social metadata, a reading-progress rail, direct native and image sharing, printable receipts, and mobile reading controls' },
        ]
    },
    {
        date: '2026-08-14',
        entries: [
            { type: '🔧', text: 'Release Radar now records the Tezos X kernel 0.9 code release while keeping mainnet governance unstarted and Octez 25.1 and EVM node 0.64 as the latest public tags' },
            { type: '🔧', text: 'Generated-data monitoring now respects the daily Nakamoto source clock, accepts an early completed Ecosystem week on Monday, and maintains one recoverable freshness incident instead of repeating the same failure alert' },
            { type: '🔧', text: 'Historical collectors now retry temporary Supabase outages without duplicating ambiguous writes, preserve last-good ledgers within their freshness budget, and still fail hard credential or schema errors' },
            { type: '🔧', text: 'Production publishing now waits for the complete static and browser validation suite before a main-branch build can reach GitHub Pages' }
        ]
    },
    {
        date: '2026-08-13',
        entries: [
            { type: '🎨', text: 'Intermediate Home headers now keep mainnet age and 1H activity together above one uninterrupted row of baker, finality, staking, and issuance pills' },
            { type: '🔧', text: 'Tezos X Promotion cards now show quorum and Yea as separate gates, reserve green for passing proposals, and call out votes that can no longer reach supermajority' }
        ]
    },
    {
        date: '2026-08-12',
        entries: [
            { type: '✨', text: 'Every Explore Tezos topic and each of its 21 Chamber launchers can now be hidden independently, with instant Undo, open-tab sync, first-paint persistence, and one Show all recovery' },
            { type: '🎨', text: 'Customize home now uses a compact topic-first Chamber manager, while topic headers and card footers keep their eye-off actions obvious, keyboard-safe, and unobtrusive' },
            { type: '🎨', text: 'The Handoff eye now aligns with the full section edge instead of floating over its copy, and Credits and sources can be hidden from the final build line or restored in Customize home' },
            { type: '🔧', text: 'Chain Heartbeat updates now keep stable DOM and reader state, retain last-good data, pause while hidden, respect reduced motion, and announce only genuinely new blocks' },
            { type: '✨', text: 'The Home block strip is now a live Chain Heartbeat with the landed block, exact next R0 proposer right, per-block operation receipts, a 16-block cadence rail, and curated on-chain signals' }
        ]
    },
    {
        date: '2026-08-11',
        entries: [
            { type: '✨', text: 'Customize home now lets each browser hide any of six major Home blocks from Setup or the block itself, with instant Undo, open-tab sync, deep-link recovery, and one-tap Show all' },
            { type: '🎨', text: 'Home block Hide controls now use the eye-off symbol without repeating the word, sit inside their block controls, and retain descriptive screen-reader labels' },
            { type: '🎨', text: 'Ecosystem Activity now leads with the top three completed-week apps above three matching desktop summary tiles, while phones retain a compact lead-app and weekly-summary view' }
        ]
    },
    {
        date: '2026-08-07',
        entries: [
            { type: '🔧', text: 'Release Radar now confirms Previewnet 0.8 and EVM node 0.64 remain the latest published artifacts, records ongoing RuntimeKeyspaces and draft Ganesha work, and keeps Octez 25.2 and Tezos X mainnet explicitly unshipped' },
            { type: '🔧', text: 'Ecosystem Activity now keeps fresh TzKT contract activity receipts while retaining historical aliases, preventing active apps from disappearing from completed-week totals' }
        ]
    },
    {
        date: '2026-08-06',
        entries: [
            { type: '🔧', text: 'Share, protocol stories, card history, Native Explorer, and every Chamber now use one topmost dialog stack with reliable focus entry, containment, Escape order, background isolation, and focus return' },
            { type: '🔧', text: 'L2 Governance, TezosCRP, and Whale Watch tabs now provide complete keyboard navigation and programmatic tab-to-panel relationships' },
            { type: '🔧', text: 'Protocol History background refreshes now retain the open timeline or Impact view, selected metric, focus, and live controls instead of rebuilding the surface under the reader' },
            { type: '🔧', text: 'Command search, aliases, browser Back and Forward, and Chamber close routes now preserve one coherent URL, title, query, and visible surface while irrelevant remote account suggestions stay out of keyboard navigation' },
            { type: '🔧', text: 'My Tezos now honors all-wallet scope on cold Story links, queues earlier-history requests visibly, and keeps Tezos X empty-state copy aligned with the view already on screen' },
            { type: '🔧', text: 'Native Explorer now labels partial TzKT reads, keeps unavailable fields distinct from real zeroes, timestamps successful coverage, and offers an in-place retry instead of presenting mixed data as complete' },
            { type: '⚡', text: 'Network Health now gives direct Chamber opens priority over background telemetry so the complete live room does not wait behind the dashboard request queue' },
            { type: '🎨', text: 'Update notices now arrive as a compact reader-controlled transmission, while Cycle History actions clear their mobile source strip and Matrix telemetry meets small-text contrast targets' }
        ]
    },
    {
        date: '2026-08-05',
        entries: [
            { type: '⚡', text: 'Scheduled Maxis and Ecosystem refreshes now ride through short OBJKT database incidents and split large Etherlink history reads into reliable weekly requests' },
            { type: '🔧', text: 'Clean, Moss, Valley, and Warzone data reveals now keep every Chamber metric in its settled text geometry, preventing temporary vertical lettering or card and view-state reflow while data arrives' },
            { type: '🔧', text: 'Release Radar now reflects the shipped Tezos X Previewnet 0.8 kernel and merged Octez 25.2 backport train while keeping both clearly separate from an absent 25.2 release and unstarted mainnet governance' }
        ]
    },
    {
        date: '2026-08-04',
        entries: [
            { type: '🔧', text: 'Scheduled data now refreshes in failure-isolated families, so one unavailable source keeps its own last-good receipt without blocking Ecosystem Activity or any unrelated Chamber; a separate audit verifies artifact age and Monday-to-Monday rollover' },
            { type: '🎨', text: 'Live Pulse cards now keep their decorative signal marks inside the icon lane on phones, leaving age labels and card copy clear across every visual species' },
            { type: '🔧', text: 'Every Chamber now shares the same keyboard, focus-return, Escape, and narrow, standard, or wide room lifecycle, while mobile category disclosures keep the reader anchored as their cards settle' },
            { type: '🎨', text: 'Market rooms now use one structural shell for headers, tabs, panels, artwork captions, and responsive titles, retiring the competing per-room layout copies' },
            { type: '🔧', text: 'Market-room tab rails now keep the newly selected view visible after rendering on narrow phones, for both pointer and keyboard navigation' }
        ]
    },
    {
        date: '2026-08-03',
        entries: [
            { type: '✨', text: 'Liquidity Baking now uses its compact monitor’s lower band for the three most recent unique baker vote switchers, with exact 2,500-block coverage and a truthful no-change state' },
            { type: '🎨', text: 'Chambers now share stable narrow, standard, and wide room geometry, full-bleed mobile sizing, responsive titles, and reduced-motion scrolling without flattening each room’s identity' },
            { type: '🔧', text: 'Update notices now remember Later across Chamber routes, collapse while a room is open, reserve reading-safe space, and use failure red only when an update actually fails' },
            { type: '⚡', text: 'Chamber launchers now reserve their hydrated geometry from first paint, while the four market rooms share one lazy structural layer for headers, tabs, panels, states, tables, and mobile artwork captions' }
        ]
    },
    {
        date: '2026-08-02',
        entries: [
            { type: '🎨', text: 'Release Radar now centers its wrapped Review due receipt on narrow cards' },
            { type: '🔧', text: 'The mobile live-block ticker now keeps the complete head level visible and lets the baker name yield space first instead of ellipsizing the block number' },
            { type: '🎨', text: 'Release Radar now marks an overdue forecast review with a quiet Review due receipt instead of an alarm-style stale banner, while retaining the review age and full timing caveat' },
            { type: '🔧', text: 'Mainnet age and its anniversary pulse now count calendar time from Mainnet Block 1 on June 30, 2018' },
            { type: '🔧', text: 'Mobile Chamber category toggles now repair large browser anchoring shifts without overriding an immediate reader scroll' },
            { type: '🔧', text: 'Capital, Ecosystem Activity, and Maxis receipts now verify on plain-HTTP LAN previews, so phone launchers and full rooms no longer report healthy generated data as unavailable' },
            { type: '🔧', text: 'My Tezos now reserves its async greeting line and quietly reconciles identity updates, keeping the drawer fixed under the reader on phones and desktops' },
            { type: '🔧', text: 'Lazy Chamber launchers now retain keyboard focus and retry transient module failures, while Liquidity Baking throttle retries preserve the exact canonical or incremental block window' },
            { type: '🔧', text: 'Mobile Chamber categories now reserve the final Network Pulse, Network Health, and Tezos X launcher heights before lazy hydration, so opening a category cannot jump the reader down the page' }
        ]
    },
    {
        date: '2026-08-01',
        entries: [
            { type: '⚡', text: 'Chamber-only modules now load on route, intent, or visibility, while the directory arrives with stable launcher geometry and near-zero layout shift instead of eagerly executing every room' },
            { type: '⚡', text: 'Chamber styles now ship as versioned minified room bundles, and large generated snapshots refresh through compact receipt checks before any full artifact is transferred again' },
            { type: '⚡', text: 'Liquidity Baking and tz4 Adoption now update incrementally instead of repeatedly downloading a 2,500-block window or the complete consensus-key history' },
            { type: '🔧', text: 'Baker Directory governance badges now use a compact integrity-checked active-baker receipt, and broken launcher summaries fail closed until the corresponding room is explicitly opened' },
            { type: '✨', text: 'Critical Minerals Chamber now maps the official 60-item U.S. critical-minerals list at /minerals/, preserving form-specific USGS supply, raw qualifiers, bounded World Bank markets, explicit gaps, and separately evidenced xCo, xNi, and RARE Etherlink receipts across five views' },
            { type: '✨', text: 'Precious Metals Chamber now brings gold, silver, platinum, palladium, rhodium, ruthenium, iridium, and osmium to /metals/, with completed-month and indicative clocks kept separate and VNXAU token activity never presented as backing or an execution signal' },
            { type: '🎨', text: 'The mobile Uranium launcher now keeps a vivid emerald glow in every theme, separates its specimen, price, metrics, 30-day pulse, and controls into collision-free rows, and removes the empty lower band' },
            { type: '🎨', text: 'The mobile Critical Minerals launcher now gives its headline, specimen, receipt metrics, and market pulse distinct collision-free rows at narrow widths' }
        ]
    },
    {
        date: '2026-07-31',
        entries: [
            { type: '✨', text: 'Uranium Chamber now unifies xU3O8 token markets, Kraken price discovery, the indicative uranium reference, physical custody receipts, Uranium.io context, and Etherlink state across four source-bounded views at /uranium/' },
            { type: '🔧', text: 'Uranium integrity receipts now verify through a deterministic browser fallback on plain-HTTP LAN previews, so phones can open the Chamber without Web Crypto while corrupted artifacts still fail closed' },
            { type: '🔧', text: 'Uranium market, venue, on-chain, and physical-representation claims now keep independent clocks and explicit boundaries, so a listing, wallet transfer, or dated custody statement can never impersonate another kind of evidence' },
            { type: '🎨', text: 'Uranium launches through a cinematic glowing-core specimen and emerald commodities-terminal interface, with the artwork plainly labeled as stylized rather than a literal depiction of U3O8 yellowcake' },
            { type: '✨', text: 'Live Pulse now leads with a reviewed Release Radar for Tezos X, Octez, and EVM-node releases, including honest confidence, supported horizons, recent highlights, exact evidence, and the next blocking signal' },
            { type: '🔧', text: 'Tezos X readiness now keeps runtime, Previewnet, tooling, proposal, Etherlink governance, and production rollout separate, so an Octez or EVM-node release can never masquerade as mainnet progress' },
            { type: '🔧', text: 'Milestone refreshes now fall back to the official Octez archive when the primary RPC has pruned an exact historical cycle-boundary block' },
            { type: '⚡', text: 'Release forecasts load from one same-origin daily receipt, preserve bounded last-good data, refresh only in visible tabs, turn visibly stale, and disappear after their review window expires' },
            { type: '🎨', text: 'Release Radar now keeps Live Pulse compact while a dedicated full-screen briefing opens all three release lanes, six Tezos X gates, dependency boundaries, recent artifacts, status history, evidence, and methodology' },
            { type: '🎨', text: 'Release Radar now fits a modestly oversized priority card with the next ship, horizon, confidence, complete blocker, and latest exciting release visible before opening the full briefing' },
            { type: '🎨', text: 'Uranium now greets the market through a cute cartoon rock mascot with a vivid emerald-energy glow, while its caption keeps the artwork clearly separate from literal U3O8 yellowcake' },
            { type: '🔧', text: 'Your Story now uses one properly sized Show changes action and carries its unseen-only filter into Transactions instead of repeating a narrow duplicate inside the recent chapter' },
            { type: '🎨', text: 'The compact Uranium launcher now uses a polished light-emerald specimen instead of a character, with a much shallower layout and a labeled 30-day pulse; the playful mascot remains inside the expanded room' },
            { type: '✨', text: 'Uranium Markets now separates live Kraken ticker and intraday candles from listing-bounded and CoinGecko daily history, with 24H through 1Y ranges, price and volume, visible axes, exact-point inspection, and honest source coverage' }
        ]
    },
    {
        date: '2026-07-30',
        entries: [
            { type: '✨', text: 'Ledger Flow now exposes every loaded counterparty through local search, five factual sorts, progressive rows, receipt-proven address composition, and exact-window flow-over-time strips' },
            { type: '🎨', text: 'Ledger Flow now caps each desktop direction at four named paths plus Other, while phones lead with the selected account, direction ratio, and selected receipt before progressively revealing more paths' },
            { type: '🔧', text: 'The Ledger Flow launcher now reuses Whale Watch’s complete 24-hour archive for a real largest-move map, observed metrics, and source-aware freshness without adding a request; browser-local resume details stay out of shares' },
            { type: '🔧', text: 'Ledger Flow now counts before it reads, aborts superseded work, keeps last-good views mounted, and labels exact versus largest-row samples, per-transfer filters, fetch time, origination, first-inbound receipts, and its tez-only scope' },
            { type: '🎨', text: 'Ledger Flow now reconciles long tails into receipt-safe directional Other nodes, grows desktop maps without overlap, and replaces the unreadable phone SVG with a full-size inbound and outbound flow list' },
            { type: '🔧', text: 'On phones, the Soon or New uptime milestone now reveals its details on the first tap and opens the linked Chamber on the second tap' },
            { type: '🎨', text: 'Chamber card utility rails now use smaller camera, link, info, and chart controls with clearer space between each action' }
        ]
    },
    {
        date: '2026-07-29',
        entries: [
            { type: '🎨', text: 'The Maxis launcher now names all ten current crown holders and their honest clocks, adds a compact protocol-season leader board on larger screens, keeps the complete Season pulse on phones, and drops its blank fixed-height tail' },
            { type: '🔧', text: 'Whale Watch, Baker Directory, and Cycle History launchers now expose their archive, observation, or oldest-source freshness instead of leaving the shared footer blank' },
            { type: '🔧', text: 'The mainnet milestone attractor now says Soon with a lighter dashed outline while approaching, then New with a stronger solid outline after the threshold is crossed' },
            { type: '✨', text: 'Live Pulse now offers one deliberately scarce daily Curio from protocol anniversaries, a 30-day baker-address rewind, or mainnet age, while yielding completely when eight stronger signals are present' },
            { type: '✨', text: 'Live Pulse now marks evidence-backed account connections such as Your stake, Your baker, Your position, Your collection, and Your .tez name, with a small bounded relevance lift while quiet cards remain unpromoted' },
            { type: '✨', text: 'My Tezos Network Context now leads with one evidence-backed While you were away card, combining up to three saved account changes with the two strongest daily network deltas and disappearing completely when neither exists' },
            { type: '🎨', text: 'New site builds now arrive through a bottom-center red System Transmission that names the latest change before offering Update & reload or Later' }
        ]
    },
    {
        date: '2026-07-28',
        entries: [
            { type: '✨', text: 'My Tezos now ranks proven account-relevant network signals ahead of general context and explains baker, stake, account-age, APY, whale-move, creator, and explicitly linked Etherlink connections without guessing across missing data' },
            { type: '🎨', text: 'The header now leads with expanded My Tezos, followed by NFT Feed, Explore, and Setup; wider screens keep both personal and NFT destinations fully labeled' },
            { type: '🔧', text: 'The mainnet-age NEW marker now stays visibly above its outline after the arrival animation settles' },
            { type: '🎨', text: 'Unseen network milestones now use a tight transparent hairline and separate NEW marker around mainnet age, then retire after opening the relevant room and re-arm only for genuinely new milestone status' },
            { type: '✨', text: 'Live Pulse now adds source-gated 7- and 30-day context, period-accurate governance, richer market context, and consensus cards only when the latest sample is genuinely exceptional' },
            { type: '🎨', text: 'Live Pulse now uses a labeled signal rail, honest per-card timing, clearer milestone trajectory copy, and complete loading, quiet-network, unavailable, and last-good states' },
            { type: '✨', text: 'My Tezos now draws from the same live candidate set, keeps milestones visible in the personal briefing, and combines account and network changes into one structured While you were away report' },
            { type: '🔧', text: 'Live Pulse refreshes now retain source-aware last-good fields for a bounded window and preserve the rendered reading surface when a later update fails' },
            { type: '✨', text: 'Every active My Tezos view now receives quiet 30-second live updates: transactions, Portfolio, Collection, Your Story, and Tezos X refresh without reloading the page or resetting filters, expanded history, charts, focus, selection, or scroll' },
            { type: '🎨', text: 'Social previews now carry the painterly Valley landscape behind high-contrast data glass, with larger titles and metric labels that remain readable in an X feed' },
            { type: '🎨', text: 'New Tezos Systems builds now use a high-contrast persistent release dock with a full-size Update & reload action and a compact Later state' },
            { type: '🔧', text: 'Long-open and cross-tab sessions now keep new builds reachable through hourly visible checks, reliable resurfacing, and a reload fallback when activation takes longer than expected' },
            { type: '🔧', text: 'Live Chamber launchers now name their source and show a relative or UTC observation time instead of an ambiguous local-time stamp' },
            { type: '🔧', text: 'Cycle History now separates scheduled capture from observed delivery cadence, while generated proofbooks disclose their six-hour schedule and Whale Watch names its exact archived window' },
            { type: '🔧', text: 'Capital now carries the CoinGecko quote observation and last-good source state into both its compact launcher and full room' }
        ]
    },
    {
        date: '2026-07-27',
        entries: [
            { type: '🎨', text: 'Valley trees now sway at one-fifth of the grass’s travel and tempo for a barely-there canopy motion' },
            { type: '🎨', text: 'Valley returns to its original rolling landscape with an organic three-quarter wooden bench, an opaque near mountain, and denser grass carrying from the distant slopes through the foreground' },
            { type: '🔧', text: 'Search suggestions now stay focused on navigation and lookup shortcuts instead of repeating the dashboard’s live milestone signal' },
            { type: '✨', text: 'Search now reaches reviewed apps, TezosCRP identities, protocol debates, milestones, TzKT aliases, approved explorer URLs, and checksum-verified Tezos or Etherlink identifiers' },
            { type: '🔧', text: 'Search ranking now understands natural multiword intent, offers safe spelling recovery, keeps asynchronous keyboard selection stable, leaves blank Enter inert, and never stores raw query history' },
            { type: '✨', text: 'KT1 results now open a native contract lens with deployment facts, decoded entrypoints, indexed tokens and events, recent flow, raw code, and related same-code deployments' },
            { type: '🔧', text: 'Whale Watch and Baker Directory launchers now keep matching desktop heights as their live summaries change' },
            { type: '🎨', text: 'Valley now doubles its data-reactive meadow banks around an earthy, naturally overhung path that meets a reflective lake, with golden seed-head waves and drifting moth-light' },
            { type: '✨', text: 'One wallet scope now governs every My Tezos tab: all included wallets are totaled by default, a specific wallet focuses Portfolio history, Transactions, Collection, Story, and linked Tezos X accounts, and non-additive baker or identity facts stay explicitly account-bound' },
            { type: '🔧', text: 'Portfolio account removal and inclusion changes now invalidate stale aggregates and immediately complete a fresh read; the visible update control is rebound on every Portfolio activation' },
            { type: '🎨', text: 'Portfolio now uses a clear multi-wallet update action, polished theme-aware scope selectors across My Tezos, a compact ten-address manager, and an explicit browser-local download notice' },
            { type: '✨', text: 'My Tezos Network Context is now a true personalized briefing: standout wallet history, capital, staking, rewards, baker, and culture facts lead into the most relevant live Tezos signals' },
            { type: '🎨', text: 'The personalized briefing now pairs a dense six-fact wallet dossier with compact live Tezos signal rows on desktop, removes forced equal-height dead space, and keeps a deliberate narrow-screen stack' },
            { type: '✨', text: 'My Tezos Overview now leads with the three newest applied transactions before the baker signal, with a direct path to the complete Transactions view' },
            { type: '🎨', text: 'My Tezos wallet connection and watch-only setup controls now share one aligned desktop action line' }
        ]
    },
    {
        date: '2026-07-26',
        entries: [
            { type: '🔧', text: 'Visible live numbers now keep their theme effect on first arrival and genuine background changes; duplicate publishers no longer cancel it, while off-screen and reduced-motion updates still settle immediately' },
            { type: '🔧', text: 'Valley live-data updates now keep compact controls at their settled height instead of briefly wrapping animated values one character per line' },
            { type: '🎨', text: 'Undelegated My Tezos guidance now gives the active-baker comparison action proper mobile breathing room and plainly invites visitors to delegate to the builder of this site' },
            { type: '✨', text: 'Undelegated My Tezos accounts now compare active bakers, see a disclosed live-capacity Baking Benjamins recommendation, and use wallet-reviewed delegation; every complete Baker Directory row also offers guarded Delegate and Stake actions' },
            { type: '✨', text: 'Tezos Systems journeys now continue through the relevant My Tezos view, adapt the existing two account cards to verified roles and active tabs, and offer a session-only return to the originating room without retaining addresses or raw routes' },
            { type: '✨', text: 'Every theme now has a compact direct-link button in the picker, so a specific look can be copied and shared without changing the selected theme' },
            { type: '🎨', text: 'The header Explore control now uses a map icon that clearly signals navigation across Tezos Systems' },
            { type: '🎨', text: 'Valley adds a warm painterly landscape behind legible data glass, with a moving live-network atmosphere and a calm static scene when reduced motion is preferred' },
            { type: '🔧', text: 'Chain comparisons now refresh monthly from source, require two checks for every published static number, expose the verification receipt, and show Algorand’s current 2.82-second average block finality' },
            { type: '🎨', text: 'Network Health now places current-cycle progress directly below Mainnet Continuity and keeps the mainnet-age counter compact' },
            { type: '✨', text: 'Network Health now shows the live percentage through the current Tezos cycle, with its cycle number, head level, remaining time, and a progress rail sourced from Octez RPC' },
            { type: '🎨', text: 'The first-visit Quick tour offer now joins the search suggestion rail as one compact action instead of inserting a bulky extra row on mobile and tablet layouts' },
            { type: '🔧', text: 'Mobile mainnet milestones now use a complete clock-hugging orbit and an opaque detail sheet that stays above live dashboard banners with reliably tappable actions' }
        ]
    },
    {
        date: '2026-07-25',
        entries: [
            { type: '🎨', text: 'Network milestones now form a thin eclipse around the running mainnet-age clock—a shorter arc while approaching and a fuller arc once crossed; on touch, the clock opens a compact explanation sheet while a clearly labeled action opens the relevant room' },
            { type: '✨', text: 'Ecosystem Activity now ranks reviewed Tezos L1 and Etherlink dapps by last-completed-week active wallet addresses, with full weekly history, YoY change, partial-week context, and contract receipts' },
            { type: '⚡', text: 'The Ecosystem launcher loads a compact integrity-checked projection while complete app histories remain deferred until the room opens' },
            { type: '🔧', text: 'Capital refreshes now retain the complete last-good exchange page when CoinGecko returns an incomplete ticker payload instead of publishing a partial market table' },
            { type: '🎨', text: 'Portfolio history now keeps its wallet selector label readable on one line instead of squeezing it into a vertical stack' },
            { type: '✨', text: 'My Tezos Portfolio history now loads exact daily total-XTZ balances for the latest year, then weekly history to each included account’s first activity, with portfolio and per-address views' },
            { type: '⚡', text: 'Exact history now reuses immutable per-address IndexedDB points, pauses off-screen, resumes missing gaps, and falls back between verified archive providers without showing liquid or partial totals' },
            { type: '🎨', text: 'My Tezos now explains its complete six-view personal room before setup and clearly separates Octez.Connect wallet pairing from watch-only address tracking' },
            { type: '🎨', text: 'My Tezos now gives wallet selectors and Tezos X actions complete labels, deliberate spacing, reliable hidden states, and a taller Portfolio history chart with one-row range controls' }
        ]
    },
    {
        date: '2026-07-24',
        entries: [
            { type: '🎨', text: 'My Tezos now gives the account dossier and browser-local recent chapter a dedicated Your Story tab, leaving Overview focused on live signals' },
            { type: '🎨', text: 'Ledger Flow and Maxi Passport now share one organized Explore this account section with equal readable cards on desktop and a clean mobile stack' },
            { type: '🔧', text: 'My Tezos Collection now completes Objkt pagination beyond the first 50 holdings, keeps newest activity first across pages, progressively reveals cards, and retries images through the HEN feed’s Objkt-CDN-first media path' },
            { type: '✨', text: 'My Tezos Transactions now gives What changed its own view with selectable transfer and NFT-interaction lanes, subtle receipt colors, and consistently padded controls' },
            { type: '⚡', text: 'Capital and Maxis launchers now hydrate from compact integrity-checked summaries, while Baker Directory governance ledgers and all full reviewed room datasets wait for an explicit Chamber open' },
            { type: '🔧', text: 'A newer verified Capital snapshot can now supersede an older in-memory launcher receipt when a tab stays open across a data deployment' },
            { type: '🔧', text: 'Delayed Maxis launcher summaries and fallback requests can no longer overwrite reviewed full data after the room has already opened' },
            { type: '✨', text: 'The public data catalogue and generated llms.txt now expose canonical destinations, refresh cadence, provenance, license boundaries, and the exact available Passport shard range' },
            { type: '🎨', text: 'First-visit help now stays compact inside the search suggestion row and leaves while search or another surface is open; the head-block syncing state no longer clips, compact controls meet a 24px target height, and off-screen TezosCRP icons defer loading and decoding' },
            { type: '🎨', text: 'Long .tez names now wrap inside their clickable Domains rows instead of clipping at live-data column widths' },
            { type: '🎨', text: 'Cycle milestones now keep the mainnet-age highlight compact behind an info control, the header names 1H Activity explicitly, and undelegated My Tezos accounts drop baker-only cards for a clear single-column overview' },
            { type: '🔧', text: 'Footer credits now contact Primate by email and link Baking Benjamins directly to its X profile' },
            { type: '🔧', text: 'Shared Chamber links now open their exact room, use clean channel attribution, and reach the restored privacy-friendly analytics collector without duplicate pageviews' }
        ]
    },
    {
        date: '2026-07-23',
        entries: [
            { type: '🔧', text: 'The header now paints its final one-hour activity shape immediately instead of briefly flashing an unstyled syncing sentence' },
            { type: '🎨', text: 'Explore Tezos and Live Pulse now share descriptive collapsible headers, compact in-place explainers, clean internal information routes, and a stable UTC clock treatment' },
            { type: '✨', text: 'My Tezos Portfolio now reconstructs a provenance-labeled year of balance and account activity beside its separate browser-observed history' },
            { type: '✨', text: 'My Tezos now includes an aggregated Tezos NFT Collection and manually linked Etherlink accounts that remain explicitly device-local and unverified' },
            { type: '⚡', text: 'My Tezos histories, rewards, holdings, and sync cursors now use bounded IndexedDB storage and a shared source-aware request queue instead of large localStorage payloads' },
            { type: '🔧', text: 'Saved-address duplicates, label commits, rapid wallet switching, partial source reads, and last-good Portfolio reloads now have explicit stable behavior' },
            { type: '🎨', text: 'My Tezos action labels remain fully readable at tablet and mobile widths across loaded theme fonts' },
            { type: '🎨', text: 'The 17 Chamber launchers are now organized into six question-led topics, with every room visible on desktop and progressive disclosure on mobile' },
            { type: '🎨', text: 'Data-rich Chamber launchers now own full rows, related lighter rooms share balanced lanes, and every preview expands to reveal its useful content without clipping' },
            { type: '✨', text: 'Quiet L1 proposal periods now retain period timing, candidate, ballot, and next-window context instead of collapsing into an empty launcher' },
            { type: '🔧', text: 'Ordinary live and freshness labels now keep a settled perimeter, reserving continuous Chamber animation for explicit watch or risk states' },
            { type: '🔧', text: 'Live Pulse now celebrates every 100th cycle from its exact Octez boundary for 72 hours, even when the generated milestone catalog or TzKT head is stale' },
            { type: '🔧', text: 'Live Pulse milestone receipts now survive quiet reconciliation and reloads, while the non-interactive Earlier today category breadcrumb has been removed' }
        ]
    },
    {
        date: '2026-07-22',
        entries: [
            { type: '🎨', text: 'My Tezos now holds a shape-correct loading frame and flows live sections through independent columns, removing blank grid holes and refresh-driven layout jumps' },
            { type: '🔧', text: 'My Tezos now clears successful domain-resolution status and names the delegated baker directly in non-baker operator signals' },
            { type: '🔧', text: 'My Tezos now stays fully off-screen during cold and hard refreshes instead of briefly appearing before its room styles load' },
            { type: '🔧', text: 'My Tezos Portfolio now partitions TzKT full balances into spendable, staked, and unstaking XTZ without counting frozen funds twice' },
            { type: '🎨', text: 'Mobile landscape now stacks mainnet age above trailing-hour activity opposite a balanced two-by-two network-signal grid' },
            { type: '✨', text: 'My Tezos now has Overview and Portfolio views, with a complete watch-only Tezos L1 summary across up to ten browser-local addresses' },
            { type: '✨', text: 'The new My Tezos Portfolio tracks total, spendable, staked, and unstaking XTZ, current USD/EUR context, local history ranges, and versioned address-only import/export' },
            { type: '🎨', text: 'My Tezos is now an adaptive wide personal room with sticky tabs, paired desktop sections, and a full baker signal band followed by four equal operator tiles' },
            { type: '🔧', text: 'Opening Ledger Flow from My Tezos now closes the mobile profile drawer first, preserving the selected address and transferring focus into the Chamber' },
            { type: '✨', text: 'Baker Directory is now a full Chamber with Discover, complete Directory, and factual Signals views at /leaderboard/' },
            { type: '✨', text: 'Whale Watch now unifies its live operation tape, complete 24-hour transfer ledger, grouped flow stories, Deep Sleep accounts, and verified Awakenings at /whales/' },
            { type: '🔧', text: 'Whale Watch now distinguishes operation IDs from related operation-group hops, uses real last-activity timestamps for dormancy, and labels gross observed transfers without claiming economic volume' },
            { type: '🔧', text: 'Whale Watch calls tez moved only from applied transfers and actual processed stake or unstake amounts, while delegation balances remain explicitly labeled context' },
            { type: '🔧', text: 'Whale Watch now requires every live operation lane to succeed, computes awakening dormancy between source receipts, and presents TzKT aliases without guessing exchange ownership' },
            { type: '🔧', text: 'Baker Discover now uses disclosed minimum-room filters and factual lexicographic ordering instead of a hidden blended fit score' },
            { type: '🎨', text: 'Whale Watch and Baker Directory launchers now keep every metric, route rail, and Open control visible from narrow phones through desktop layouts' },
            { type: '✨', text: 'Cycle History is now a first-class Chamber at /history/, with shareable range and metric focus across the fifteen captured Tezos signal charts' },
            { type: '🎨', text: 'The footer authorship now introduces Primate, Baking Benjamins, and Tez Capital in one shorter, more direct sentence' },
            { type: '🎨', text: 'The site footer now reads as five centered, evenly spaced lines, with the build pill alone at the bottom and no decorative bullets leading a row' },
            { type: '🎨', text: 'The lower header row now places trailing-hour TX, XTZ moved, and NFT activity immediately right of mainnet age, while preserving the metric pills in their original lane and removing the clipped copy from the live block ticker' },
            { type: '✨', text: 'Site credits now identify Primate as the baker Baking Benjamins, invite support through BakingBenjamins.tez or baking.tez, and offer a wallet-reviewed direct delegation action for connected visitors' },
            { type: '✨', text: 'Capital Markets now leads with a full-width XTZ/USD daily-close chart, range open/high/low/latest context, and an accessible 90-day price line on the Capital launcher card' },
            { type: '🔧', text: 'The header no longer repeats a personalized greeting or join-era story beside My Tezos, and first visits stay quiet while the search field itself explains the / shortcut' },
            { type: '🔧', text: 'Ledger Flow now paginates the complete selected transfer window, so active accounts no longer show partial counterparty totals from only their newest 60 transactions' },
            { type: '✨', text: 'TezosCRP now has a Records desk for all-time category record holders, selectable calendar-year standings, annual leaders, and explicit shared records when award counts tie' },
            { type: '🎨', text: 'TezosCRP now carries Maxis-inspired archive theater across its launcher and Recognition Hall, with an official-round pulse, category-badge hero, and distinct gold, silver, and bronze recognition rows' },
            { type: '🎨', text: 'The full-width Maxis, TezosCRP, and Tezos Domains launchers now use tighter desktop shells and compact tablet layouts with less empty space before their footer rails' },
            { type: '🔧', text: 'TezosCRP now consolidates verified handle changes, spelling variants, and cross-platform identities while preserving every originally published recipient and source receipt' },
            { type: '🔧', text: 'TezosCRP identity continuity now comes from an auditable high-confidence registry, with uncertain lookalikes held for review instead of being guessed' }
        ]
    },
    {
        date: '2026-07-21',
        entries: [
            { type: '✨', text: 'The new TezosCRP Recognition Hall preserves every official Tezos Commons monthly community award by identity, category, month, and source receipt' },
            { type: '🔧', text: 'TezosCRP counts category recognitions separately from recognized months and does not invent per-person XTZ totals when official posts omit payout amounts' },
            { type: '🎨', text: 'TezosCRP displays all nine official category badges and keeps its four archive views visible and contained on mobile' },
            { type: '🔧', text: 'Shared Chamber launchers now retain their normalized title and Open controls after data hydration, with enough Network Pulse clearance at tablet widths' },
            { type: '🔧', text: 'Tezos L1 Governance now leads quiet proposal periods with No Proposal while keeping Proposal period as supporting context, matching the L2 Chamber hierarchy' },
            { type: '✨', text: 'Capital Chamber now compares Tezos L1 block fee pools with Etherlink L2 transaction fees, average user costs, and gas-price history without inventing a combined total' },
            { type: '🔧', text: 'Capital range controls now show only selectable periods, label the room range explicitly, and present Art as a fixed 30-day source window instead of four dead choices' },
            { type: '✨', text: 'Searching for network fees, transaction costs, or gas now opens the sourced fees-by-layer surface directly' }
        ]
    },
    {
        date: '2026-07-19',
        entries: [
            { type: '✨', text: 'The Baker Leaderboard now shows launch-era OG, through-2021 Veteran, accepted-proposal, and consecutive ballot-streak signals with a factual badge legend' },
            { type: '🔧', text: 'Baker governance badges now distinguish accepted proposal initiators from ordinary proposal upvotes and use exact completed Exploration/Promotion ballot streaks instead of a synthetic reliability grade' },
            { type: '✨', text: 'Capital Chamber now connects Tezos and Etherlink activity, markets, real-world assets, and the art economy through four sourced views at /capital/' },
            { type: '🔧', text: 'Live data now refreshes quietly without auto-scrolling the Live Pulse, shifting the page, resetting Chamber or feed position, replaying entrances, or dropping focus and text selection' },
            { type: '⚡', text: 'Dashboard, My Tezos, Tezos X, governance, Domains, tz4, Liquidity Baking, whales, sleeping giants, and HEN now defer hidden-tab polling and reconcile fresh values into the existing browsing state' }
        ]
    },
    {
        date: '2026-07-18',
        entries: [
            { type: '🎨', text: 'Direct room pages no longer leave a redundant route-introduction panel behind after their live Chamber or My Tezos appears' },
            { type: '🔧', text: 'My Tezos now has a direct /my route that opens the personal dashboard without requiring an address' }
        ]
    },
    {
        date: '2026-07-17',
        entries: [
            { type: '🎨', text: 'The site colophon now rests directly on the page without an enclosing panel' },
            { type: '🎨', text: 'The NFT Feed header doorway now keeps its full label and frame when the desktop control row gets tight' },
            { type: '✨', text: 'Maxis now crowns an L2 Governance Maxi from each active baker’s distinct completed Etherlink FAST, SLOW, and Sequencer participation windows' },
            { type: '🔧', text: 'L2 governance careers now reconcile official period bounds with complete TzKT receipts, attribute voting-key activity to its represented baker, and stay independent of frozen protocol seasons' },
            { type: '🔧', text: 'The L2 Chamber now verifies the documented FAST, SLOW, and corrected Sequencer contracts instead of inferring the current set from one creator account' }
        ]
    },
    {
        date: '2026-07-16',
        entries: [
            { type: '🔧', text: 'The My Tezos cycle clock now ticks without retriggering the theme reveal animation every second' },
            { type: '✨', text: 'Tezos X Governance now recounts every represented baker receipt from first to latest with its ballot, exact UTC time, L1 voting power, voting-key attribution, cumulative quorum progress, and the receipt that crossed quorum' },
            { type: '⚡', text: 'Queued TzKT requests now start their deadline when they actually leave the shared throttle, and Tezos X Governance retries delayed indexers with bounded backoff instead of a fixed noisy loop' },
            { type: '🔧', text: 'Governance and Network Pulse now keep quiet proposal periods, ballot thresholds, monotonic contract totals, freshness, and unavailable history distinct instead of borrowing older or incompatible signals' },
            { type: '✨', text: 'Staking now keeps a persistent incremental archive of qualifying moves, resumes from per-action high-water marks, and adds address search plus filtered CSV export' },
            { type: '🔧', text: 'Tezos X now separates active-account history from lifetime addresses and labels gas estimates in XTZ, while Domains, Ledger Flow, Network Health, Maxis, tz4, and Liquidity Baking use clearer clocks, counts, and empty states' },
            { type: '✨', text: 'ctez positions can now be inspected read-only without replacing the saved wallet, while closing remains locked to a connected matching owner' },
            { type: '🎨', text: 'Governance, Liquidity Baking, Staking, and tz4 tables now support local search, and shared UTC, pluralization, arrows, deltas, and loading treatments are consistent across Chambers' },
            { type: '🎨', text: 'The L2 live action log now occupies the open column beside an active proposal or Promotion vote instead of leaving a large blank desktop lane' },
            { type: '✨', text: 'Tezos X Governance now leads with the active L2 phase, countdown, next gate, thresholds, recent baker actions, and direct paths to the official vote, docs, and L1 Chamber' },
            { type: '🔧', text: 'Active L2 votes now become the highest-priority What’s Hot alert immediately, without waiting for the slower historical proposal scan' },
            { type: '🔧', text: 'Footer credits now preserve natural spacing around linked names and sit in their own clearly separated zone below the Handoff' }
        ]
    },
    {
        date: '2026-07-15',
        entries: [
            { type: '🎨', text: 'The separate site footer is now a compact colophon rail, keeping identity, infrastructure, links, and build status together on one composed desktop line' },
            { type: '🎨', text: 'The Handoff now ends as its own navigation surface, with the quieter attribution, source, license, and build footer restored as a distinct layer underneath' },
            { type: '🎨', text: 'The bottom of every page now becomes one Handoff: a contextual next destination, a six-stop Tezos Systems lifeline, an optional choose-for-me route, and the complete map folded quietly underneath' },
            { type: '✨', text: 'Network milestones now use shared catalog and on-chain timing, so round-number crossings arrive consistently, expire honestly after 72 hours, and become the live pulse’s largest ceremonial cards' },
            { type: '🎨', text: 'What’s Hot Today now grows from quiet signals into headliners, peacocks, and historic cards, with distinct visual species for whales, consensus, domains, staking, Maxis, NFTs, Tezos X, and more' },
            { type: '✨', text: 'The live pulse now catches large stake moves, Liquidity Baking threshold changes, Maxis crown changes, and more Chamber-native events while routine filler yields to the strongest four or more stories' }
        ]
    },
    {
        date: '2026-07-14',
        entries: [
            { type: '🔧', text: 'Public builder attribution now uses Primate and links directly to the BakingBenjamins X profile across the site, metadata, and shared cards' }
        ]
    },
    {
        date: '2026-07-13',
        entries: [
            { type: '🎨', text: 'Governance vote logs now wrap long status context and reserve enough room for turnout values on narrow mobile screens' },
            { type: '🎨', text: 'The Tezos X Chamber card now keeps its live tape clear of the freshness and Open rail on narrow mobile screens and fallback fonts' },
            { type: '🎨', text: 'The live block ticker now reserves enough font-relative room for eight-digit mainnet levels across browser and font environments' },
            { type: '🔧', text: 'Pretty Chamber routes now open in place from the dashboard, follow Back and close state correctly, and avoid reloading the room already in view' },
            { type: '🔧', text: 'My Tezos now leads with the wallet’s live operator and reward signal, labels attestation power and missed-right windows explicitly, shares the cached XTZ price, and keeps optional address journeys at the bottom' },
            { type: '⚡', text: 'Headline telemetry now refreshes every 15 minutes while heavier sweeps stay on two hours, and shared protocol and governance JSON assets load once per session' },
            { type: '🎨', text: 'Freshness stamps now use one source-aware relative-or-UTC dialect, guide pages have local slash search, and the guided tour can be replayed from Settings without colliding with search' },
            { type: '🎨', text: 'Controls inherit the site typeface, terminal UI uses one mono, theme fonts load only when active, numeric chips stop reflowing, and mobile ticker and overlay edges stay contained' },
            { type: '🎨', text: 'Staking now sits between tz4 Adoption and Liquidity Baking in one balanced row, every Chamber uses the same compact uppercase title treatment, and info popovers stay inside the viewport' },
            { type: '🔧', text: 'Every Chamber card now opens from its quiet surface as well as its Open control, while links, sharing, snapshots, and info controls keep their own actions' },
            { type: '🔧', text: 'Finality now starts from an honest cached or protocol estimate while live cadence samples, partial network snapshots no longer replace good cached data, and calculator compounding follows current protocol cycle timing' },
            { type: '🎨', text: 'Clean-theme launcher accents, health states, freshness labels, footer metadata, dark-theme descriptions, HEN lore controls, and first-visit help now remain readable without overlapping' },
            { type: '⚡', text: 'Widget baker counts use the aggregate endpoint, all widget refreshes pause in hidden tabs, and Markdown output now links to the live widget instead of treating HTML as an image' },
            { type: '🔒', text: 'Embeddable widgets no longer load third-party analytics, security reporting metadata is now published, and plugin metadata points to a site-owned read-only OpenAPI document' },
            { type: '🔧', text: 'Service-worker updates now wait for a visible Update action, offline navigation has one honest explanation page, route-rewritten favicons stay rooted, and hash theme links apply before first paint' },
            { type: '🔧', text: 'My Tezos address errors now appear beside the active empty-state form with live assistive announcements, notifications use an existing app icon, and legacy leaderboard caches are retired' }
        ]
    },
    {
        date: '2026-07-12',
        entries: [
            { type: '🎨', text: 'Explore now fits its useful first choices on one mobile view: Chambers leads, Network Pulse, Staking, and Maxis follow, and specialist categories stay folded until requested' },
            { type: '🔧', text: 'The mobile corner gift now has its own slot beside the top price rail, scrolls away with it, and no longer paints over telemetry or the centered header' },
            { type: '🎨', text: 'Staking, Governance, and Bakers guides now keep their mobile header to one readable row and place the full guide navigation behind a native Explore disclosure' },
            { type: '🔧', text: 'Keyboard visitors now get a sitewide skip link, consistent visible focus, and correctly named dialog semantics in the initial HTML before application scripts finish loading' },
            { type: '🔧', text: 'Governance retry copy now keeps its time label meaningful, HEN filters expose visible Source, Price, Edition, and Sort groups, and the calm Start Here page is linked without forcing a first-visit redirect' }
        ]
    },
    {
        date: '2026-07-11',
        entries: [
            { type: '🔧', text: 'Mainnet age is now labeled as elapsed chain history rather than a 100% availability claim, with incident monitoring, live block freshness, and protocol continuity explained as separate measurements' },
            { type: '🔧', text: 'My Tezos and Rewards Tracker now separate baker, staker, delegator, inactive, and no-role states; current-cycle values never borrow an older reward row, and unavailable APY inputs no longer become hard-coded estimates' },
            { type: '🔧', text: 'Chain comparisons now defer Tezos concentration to live one-third and two-thirds Network Health calculations, remove composite winner scores, date peer snapshots, and expose methodology and primary references' },
            { type: '🎨', text: 'All 14 palettes now meet small-text contrast contracts; reduced-motion disables pseudo and canvas effects; Chamber launchers use native actions; dialogs contain focus, close with Escape, and return focus to the current opener' },
            { type: '⚡', text: 'API calls now have bounded deadlines and explicit live, stale, partial, or unavailable provenance; the service worker keeps a compact bounded shell but returns an explicit failure instead of silently replaying cached API data as current' },
            { type: '🔒', text: 'HTTPS enforcement is active, HEN now owns a canonical live /hen/ route with working media policy, generated Chamber routes carry unique page schema and introductions, and GitHub CI validates static and browser contracts' },
            { type: '🎨', text: 'Discovery now unfolds progressively: contextual rails stay visible, standalone atlases collapse until requested, and Network Pulse and Staking show four meaningful next steps instead of twelve-room directories' },
            { type: '🔧', text: 'Command search now opens with eight useful starting points, reveals the complete 47-destination directory only through All 47, and the lower start-anywhere console no longer repeats six recipe cards' },
            { type: '✨', text: 'Every discovery surface now closes the loop: the complete map includes Dashboard plus nested Maxis, comparison, and widget views, Explore points to the full directory, and every semantic route can circle through the whole site' },
            { type: '🔧', text: 'Search, sitemap XML, canonical URLs, share and copy links, native Chamber maps, machine-readable feature inventory, and generated route shells now agree with the same canonical destination manifest' },
            { type: '🔧', text: 'Scheduled Maxis refreshes now timestamp each active protocol-season snapshot immediately before resolving its fixed TzKT transaction boundary, preventing slower upstream fetches from invalidating the scan' },
            { type: '✨', text: 'Command search now opens into the complete canonical destination map and finds deeper Maxis lanes, direct chain comparisons, Chambers, Network Health concepts, recovery tools, and Settings actions including Share, Export, Shortcuts, and Changelog' },
            { type: '🎨', text: 'Mobile search now stays compact as a one-line shortcut rail, expands into a viewport-contained command sheet, clears shortcuts once typing begins, and keeps header stat explainers from overlapping the ticker or search controls' }
        ]
    },
    {
        date: '2026-07-10',
        entries: [
            { type: '✨', text: 'Tezos Systems now behaves as one connected map: command search, the lower Tezos Loop, the complete footer directory, standalone pages, and Chamber next-step rails all lead into the same current rooms, signals, guides, and tools' },
            { type: '🔧', text: 'Command search now ranks exact intent first, keeps visible rows attached to the correct action, removes duplicate Chamber results, and exposes Staking Chamber, Tezos Maxis rooms, Network Snapshot, Nakamoto Coefficients, What’s Hot Today, and Maxi Passport trails' },
            { type: '✨', text: 'The new Staking Chamber shows the latest stake and unstake moves over 10,000 tez, the current staking ratio and 7-day direction, a complete applied-operation archive, and per-mover Ledger Flow and receipt trails' },
            { type: '🔧', text: 'Header stat explainers now fully disappear after dismissal instead of lingering as translucent panels over the live ticker and search controls' },
            { type: '🎨', text: 'Themes now carry their own UI, display, and data typefaces, with a larger dedicated uptime counter and a truly centered mobile uptime line even during milestone celebrations' },
            { type: '🔧', text: 'Tezos Systems source now uses MPL-2.0 file-level copyleft, with Primate project authorship, Tez Capital co-founding affiliation and RPC credit, and public Source and license links in the footer' },
            { type: '✨', text: 'Maxi Passport now opens from .tez names and subdomains, resolves address-first with the owner as a safe fallback, and leaves the saved My Tezos identity unchanged' },
            { type: '🔧', text: 'Visit streaks now appear only when a new local day is recorded, skip the redundant Day 1 toast, and explain their browser-local, just-for-fun rules from Settings' },
            { type: '✨', text: 'My Tezos now keeps a visible local wallet set and can explicitly combine saved XTZ balances with privacy context and partial-result handling' },
            { type: '🔧', text: 'Network Pulse now fills its lower launcher row from the latest collected history when the lightweight live refresh omits APY and activity totals' },
            { type: '🎨', text: 'Network Health now places Nakamoto Coefficients directly above the full-width Consensus Lens for earlier decentralization context' },
            { type: '✨', text: 'Network Health Consensus Lens now spans the full chamber and shows Teztale observer reception as a power-weighted histogram, exact two-thirds and 90% arrival averages, plus validation-to-quorum phase timing' },
            { type: '✨', text: 'Nakamoto Coefficients now include dedicated print and tweet-ready share cards with live thresholds, source context, and the address-versus-operator caveat preserved' },
            { type: '✨', text: 'Network Health now compares live address-level Nakamoto coefficients at Tezos’ one-third and two-thirds thresholds with dated Chainspect, Edinburgh EDI, and CoinClear reports plus methodology context' },
            { type: '🎨', text: 'The Tezos Maxis Chamber now keeps its opeculiar concept credit once, centered in the footer instead of leaving it stranded inside the hero' },
            { type: '🎨', text: 'Maxis top-three standings now rise on gold, silver, and bronze metallic podiums, with the large polished crown reserved for the gold winner across themes and mobile' },
            { type: '🎨', text: 'The Tezos Maxis launcher now fills its Chamber card with readable lane chips and a compact season pulse, while the open room uses cleaner mobile gutters and tab geometry' },
            { type: '🔧', text: 'Maxis now distinguishes unavailable season data from a genuinely empty season and labels active, settling, and finalized results with phase-accurate boundaries, cutlines, and honors' },
            { type: '✨', text: 'Finalized Champions now expose each winner’s address, score, Ledger Flow trail, source receipt, final standings, and frozen rules' },
            { type: '🔧', text: 'Maxis rank shares now preserve their room, season, and lane context; standings actions open inline and scroll fully into view with unique accessible controls; and device-local sharing rituals stay separate from verified career records' },
            { type: '🎨', text: 'Maxis season and close controls now share one balanced corner system, matching 44 px circular treatment, and mirrored desktop/mobile insets instead of straddling the hero border' },
            { type: '✨', text: 'Tezos Maxis now opens on the canonical crown board, restoring the all-lane overview and each lane’s honest all-time, all-time-active, live, rolling, or cross-lane clock before the protocol-season game layer' },
            { type: '🔧', text: 'Governance Maxi now keeps its enduring all-time-active crown and current voting-period context, while protocol-season governance is labeled as a separate episodic race rather than replacing the career record' },
            { type: '✨', text: 'Maxi Passport now aggregates verified season shards into enduring badges, career high-water marks, and cross-season breadth while keeping current-season progress separate' }
        ]
    },
    {
        date: '2026-07-09',
        entries: [
            { type: '✨', text: 'Tezos Maxis seasons now run from one protocol activation to the next, with a circular season selector, one-lane race views, rank movement, exact cutoff gaps, and honest open-ended timing before the next activation is known' },
            { type: '✨', text: 'Maxi Passport now turns a Tezos address into a progression page for stable badges, active lanes, near misses, supported streaks, personal bests, and same-season progress toward Unicorn' },
            { type: '✨', text: 'Crown Hall now preserves hard mixed-clock objective leaders while Champions archives completed seasons and Honors reward climb, consistency, debut, breadth, and comeback separately from crowns' },
            { type: '🔧', text: 'Maxis OBJKT mint and sale collection now paginates at the supported page size, excludes old-token remints from new drops, and publishes completeness receipts so a capped response cannot masquerade as a complete ranking' },
            { type: '🔧', text: 'Transaction Maxi now uses a resumable exact protocol-window scan with a fixed block boundary, replacement-tail replay, and a reconciled TzKT row count before it can publish a crown or Passport progress' },
            { type: '🔒', text: 'New Maxis seasons now open immediately at activation while the prior season passes a concurrent 24-hour index-settlement guard and exact-boundary frozen-evaluator rebuild before permanent champion badges or archives are published' },
            { type: '🔒', text: 'Frozen evaluator versions, lane catalogs, stable Passport shard receipts, and season-scoped repeat badges now keep old champions and achievements intact as later Maxis seasons evolve' },
            { type: '⚡', text: 'Maxi Passport shards now use stable compact JSON behind the same raw SHA-256 integrity checks, cutting the current season envelope from roughly 49 MB to 31 MB and restoring safe protocol-season growth room' },
            { type: '✨', text: 'My Tezos now hands the active saved address directly into Maxi Passport without overwriting that saved identity' },
            { type: '🔧', text: 'Tezos Maxis now credits opeculiar for the chamber idea and keeps selected category titles clear of the sticky jump rail' },
            { type: '✨', text: 'Tezos Maxis now opens with a sticky category jump rail and gives every category leader a gleaming crown' },
            { type: '🎨', text: 'Approaching network milestones now sit directly to the right of the uptime year counter while the larger uptime proof keeps visual priority' },
            { type: '✨', text: 'Tezos Maxis now expands every category into a top-ten leaderboard, with tweet-ready rank receipts and exact Ledger Flow trails for every account' },
            { type: '🎨', text: 'The Tezos Maxis launcher now uses its full card for a trophy-style Unicorn stage and a fuller nine-lane hall of current winners' },
            { type: '🎨', text: 'What is hot today now centers its live progress controls beneath the signal carousel' },
            { type: '✨', text: 'Tezos Maxis now spots the leading art, mint, DeFi, gaming, transaction, governance, and staking accounts, with a cross-lane Unicorn and direct Ledger Flow trails' },
            { type: '⚡', text: 'Network Pulse now keeps cached launcher stats visible while background refreshes warm in with quieter sync states' },
            { type: '🎨', text: 'What is hot today now pauses rotation on touch or scroll and shows compact position controls for the active signal' },
            { type: '🔧', text: 'Drawers, modals, help nudges, chamber explainers, tap targets, and freshness motion now behave more cleanly across keyboard, touch, and mobile views' },
            { type: '🔧', text: 'Cycle History now closes with Escape, first-visit help yields to open surfaces, and long Domains and Maxis labels stay readable on mobile' },
            { type: '⚡', text: 'Milestone thresholds now refresh through the generated-surface cadence after 14 days or 100 commits, with a live TzKT catalog and runtime fallback' },
            { type: '🔧', text: 'Approaching milestones now target the final 14 days and can never take over What is hot today or the uptime header more than 30 days early' },
            { type: '✨', text: 'Milestone cards now have a Share control with branded celebration captures and receipt, I was here, long-game, and live-watch tweet styles' },
            { type: '🎨', text: 'The milestone link beside the uptime runtime is now 69% of the counter type scale' },
            { type: '🎨', text: 'Milestone hot cards and the uptime proof now share a stronger contained Tezos protocol trace, with a prominent milestone marker beside the glowing uptime runtime and active-only living motion' },
            { type: '🔧', text: 'The milestone marker is now a separate link to Network Pulse or the most relevant chamber while uptime continues to open Protocol History' },
            { type: '🔧', text: 'Milestones now celebrate only observed threshold crossings, keep their full 72-hour receipt, and cannot immediately re-arm after expiry' },
            { type: '✨', text: 'What is hot today now promotes round-number Tezos milestone cards for blocks, funded wallets, transactions, contracts, bakers, staking, burn, uptime, upgrades, tokens, and rollups' },
            { type: '🔧', text: 'Approaching milestones now stay honest and live while first-run baselines no longer turn old round numbers into fresh celebrations' },
            { type: '🔧', text: 'Milestone cards now expose confirmation status to assistive technology and carry concise context into the header marker' },
            { type: '✨', text: 'Tezos uptime anniversaries now take over the header proof with a congratulatory message and lead What is hot today with a bold live milestone card' },
            { type: '🎨', text: 'The header uptime statement now uses natural counter spacing, tighter caption scale, hover feedback, and a clearer NFT feed doorway on mobile' },
            { type: '🎨', text: 'The header now promotes NFT feed into the main nav and gives elapsed mainnet age more visual weight' },
            { type: '🎨', text: 'The header uptime counter now rolls in before the live stat pills fade on one by one, keeping welcome and streak toasts queued until the hero settles' },
            { type: '🔧', text: 'Network Pulse launcher now clears its opening state from the normal background hero refresh even when full optional stats stay hidden' },
            { type: '🔧', text: 'Generated route, sitemap, root OG, chamber OG, governance, compare, and CSS surfaces now refresh through one commit/scheduled automation path' },
            { type: '🎨', text: 'Aurora live-number updates now resolve through a calm teal-to-violet glyph wave inspired by Matrix decode motion' },
            { type: '🎨', text: 'Ember, Signal, Clean, Abyss, Moss, and Warzone now use bespoke Kindle, Sweep Lock, Delta Tick, Sonar Echo, Mycelial Bloom, and Target Lock value transitions' },
            { type: '🔧', text: 'The finality pill now stays still when a live refresh recalculates the same visible value' },
        ]
    },
    {
        date: '2026-07-08',
        entries: [
            { type: '✨', text: 'Network Pulse now includes sourced Market, health, governance, Tezos X, staking, Liquidity Baking, and sleeping-giant cards with source ages and history charts' },
            { type: '🎨', text: 'Network Pulse launcher is now a denser ten-cell chamber strip with cached 24h movers, seven-day mini sparklines, and direct category jumps' },
            { type: '🔧', text: 'Network Pulse density polish now keeps the strip collision-free, fills the price cell after the price bar wakes, quiets inactive ballot cards, and labels dollar deltas' },
            { type: '🔧', text: 'Network Pulse now updates its launcher from the shared stats refresh, keeps stacked history charts from unlocking the page, and wraps mobile category pills inside the viewport' },
            { type: '✨', text: 'Network Pulse cards now show 24h deltas, seven-day sparklines, history chart buttons, cleaner room links, and route-safe category navigation' },
        ]
    },
    {
        date: '2026-07-07',
        entries: [
            { type: '✨', text: 'Network Pulse is now a Chamber with categorized live stat cards, adjacent room links, search routing, and a direct /pulse/ page' },
            { type: '🎨', text: 'The header now tucks the current protocol beside the Tezos Systems wordmark and moves the live NFT feed next to uptime' },
            { type: '🔧', text: 'HEN mobile filters now keep the toggle anchored while the filter tray opens below it' },
            { type: '🎨', text: 'The site favicon now uses a chunky Tezos tz monogram that stays readable in light and dark browser tabs' },
            { type: '🎨', text: 'HEN mode now keeps the live block number in the header only so the left status line stays readable' },
            { type: '🎨', text: 'Collapsed Chambers now lines up with the Baker Leaderboard spacing and has a matching section info button' },
            { type: '🔧', text: 'Explore direct-link buttons now sit as small circular badges just left of status pills without widening the launcher' },
            { type: '🔧', text: 'Explore no longer repeats the same live network proof in the Command Center intro before the live rows below it' },
            { type: '🎨', text: 'Explore launcher rows now keep HEN and Tezos Domains link text formatted like native tools while aligning every status pill on the same rail' },
        ]
    },
    {
        date: '2026-07-06',
        entries: [
            { type: '🎨', text: 'Explore is now a Tezos Command Center with a Chambers status hero, Happening Now signals, .tez identity, quiet copy actions, and collapsed recovery tools' },
            { type: '🔧', text: 'Explore toggle states now stay readable at full contrast and sync their visible labels, titles, and ARIA state through one launcher helper' },
            { type: '🎨', text: 'The top uptime proof badge now stays shorter and squarer than the live stat pills in the header' },
            { type: '🎨', text: 'The live block ticker now gives baker names a little more room before truncating' },
            { type: '✨', text: 'Live Pulse now tracks tz4 switches, baker registrations, .tez auctions, Tezos X activity, L2 governance, NFT market heat, contested rounds, protocol lore days, and sleeping-giant awakenings' },
            { type: '🔧', text: 'Finality pill updates now animate only the changed pill without making the baker count or neighboring live stat pills jiggle' },
            { type: '🎨', text: 'The stacked header now centers the Tezos Systems wordmark, protocol/feed chips, and My Tezos/Explore/Settings controls on small desktop and mobile screens' },
            { type: '✨', text: 'Live Pulse now catches major whale moves and Network Moments as they happen, routes cards through the site map, and remembers whether today is running hotter than yesterday' },
            { type: '🔧', text: 'The command deck no longer repeats protocol history with the extra upgrade ribbon under search' },
            { type: '🔧', text: 'Network Context activity copy now treats near-baseline transaction volume as steady instead of calling tiny positive drift busy' },
            { type: '🎨', text: 'The header block now has roomier side padding around the title, controls, uptime proof, and live stat pills' },
            { type: '✨', text: 'The live block ticker now anchors a quiet 1H activity rail on wide screens — transactions, XTZ moved, NFT transfers, and the latest whale — plus per-block minted and fee totals' },
            { type: '🎨', text: 'The top shell now groups title, protocol, NFT feed, uptime, and live network pills into one responsive console across themes' },
            { type: '🎨', text: 'Header typography now steps down more cleanly from the wordmark to uptime and live network pills on wide screens' },
            { type: '🎨', text: 'The masthead now sits directly on the themed canvas while keeping the uptime rail and live pills aligned to the page column' },
            { type: '🔧', text: 'Header stat pills now open anchored, dismissible explainers with their all-time chart action kept inside the popover' },
            { type: '🎨', text: 'Live NFT feed doorway is now a themed header pill across every theme, with HEN keeping its terminal treatment' },
        ]
    },
    {
        date: '2026-07-05',
        entries: [
            { type: '🎨', text: 'Visit streak, first-visit, share, and Network Moment toasts now share a smoother bottom rail with longer welcome timing and animated safe-area settling' },
            { type: '🔧', text: 'Network Moments now only celebrate forward milestone movement, keeping declining thresholds out of victory toasts' },
            { type: '✨', text: 'SEO pages now share a connected Tezos Systems map, footer, and nav path back into the live dashboard and chambers' },
            { type: '✨', text: 'Protocol Anthology now has a crawlable /anthology/ doorway for the self-amendment story room' },
            { type: '✨', text: 'My Tezos now greets returning accounts and adds an always-available era card from the Story panel' },
            { type: '✨', text: 'The baker leaderboard now includes a three-question delegator match flow with shortlist actions' },
        ]
    },
    {
        date: '2026-07-04',
        entries: [
            { type: '🔧', text: 'Leaderboard open delegation room is now a filter and capacity dot, leaving the baker badge slot for scarcer Veteran and Rising signals' },
            { type: '🔧', text: 'Cycle whispers now wait for a real prior cycle and only announce when the new cycle has just begun' },
            { type: '🔧', text: 'First-visit help nudges now lift toast buttons above the prompt so Share and Dismiss stay clickable on desktop and mobile' },
            { type: '🔧', text: 'Leaderboard descriptors now skip unavailable reliability data and reserve Veteran and Rising badges for scarcer baker signals' },
            { type: '✨', text: 'Tezos Systems now sequences welcome, streak, network, anniversary, and cycle toasts so live moments arrive one at a time after the hero settles' },
            { type: '✨', text: 'The calculator now opens with a working 1,000 XTZ lab, animated results, live-rate APY context, first-payout timing, and private-by-default projection sharing' },
            { type: '🎨', text: 'Baker rows now show earned descriptors, mark your saved baker, and share guild-style cards with live block proof seals' },
            { type: '🎨', text: 'Governance participation now renders as a quorum vessel during ballot periods, with warning color reserved for late-and-low turnout' },
            { type: '✨', text: 'Protocol History now adds the alphabet march, live activation ceremony hooks, and wax-sealed share cards across story, report, ranking, chamber, moment, and projection captures' },
            { type: '🔧', text: 'Upgrade totals now count Paris C as a documented Paris follow-up instead of a separate self-amendment, so public totals show 21 upgrades while keeping the history record visible' },
            { type: '🔧', text: 'Protocol Anthology volume and chapter labels now use the same 21-upgrade convention instead of the raw 22 protocol-record archive length' },
        ]
    },
    {
        date: '2026-07-02',
        entries: [
            { type: '🔧', text: 'The live block ticker now updates its block, baker, health, and Octez text without data-magic or line-change reveal effects' },
            { type: '🔧', text: 'Large live numbers now use the theme-aware data-magic reveal when they change, including the hero finality, baker, staking, and issuance pills' },
            { type: '🔧', text: 'Big chamber numbers now opt into the same per-theme reveal layer across chamber cards and opened chamber rooms when live values change' },
            { type: '🎨', text: 'Aurora-style number reveals now use a clearer focus-and-glow pass so the per-theme effect is visible without becoming noisy' },
        ]
    },
    {
        date: '2026-07-01',
        entries: [
            { type: '🎨', text: 'The homepage continuity panel is now a compact protocol ribbon that links each upgrade into the Protocol Anthology and keeps governance status one tap away' },
            { type: '🔧', text: 'Tezos X no longer asks Blockscout for an unsupported active-address chart and falls back to the supported address count instead' },
            { type: '🎨', text: 'Mobile theme wordmarks now fit narrow screens across the retro themes, and the What is hot today strip stays contained while it scrolls' },
            { type: '🔧', text: 'HEN live mode now lets quiet newest polls become a real listening state, keeps arrival chrome out of the expanded viewer, and stops arrow/random shortcuts from firing behind open artwork' },
            { type: '⚡', text: 'HEN now reuses boot data for first render, pages through busier mint windows, caps long-session caches, and only updates card timestamps while the overlay is active' },
            { type: '🔧', text: 'HEN CLI dismissals now clear old scrollback, artist commands validate Tezos addresses, desktop filters show an overflow fade, and the /hen/ route now renders as a crawlable entry page' },
            { type: '🎨', text: 'HEN is now a selectable site-wide theme with square CRT dashboard chrome, mono typography, cyan and green data accents, scanlines, and reduced-motion safeguards' },
            { type: '✨', text: 'HEN live feed entry points now appear from the HEN-themed header, Explore, and the NFT lane while opening the existing Teia-first overlay in place' },
        ]
    },
	{
		date: '2026-06-30',
		entries: [
			{ type: '🔧', text: 'HEN mode now keeps live terminal output, new-mint notices, collecting hints, and idle state off the grid flow so visible art no longer jumps when the system speaks' },
			{ type: '✨', text: 'HEN live arrivals now show a floating new-mints pill, source-tab pulses, a now line, and a now-playing arrival panel while preserving scroll position away from the top' },
			{ type: '🎨', text: 'HEN cards now distinguish Teia and OBJKT with source edge rules, tighter contact-sheet spacing, calmer hover choreography, video hover playback, and a cooling amber fresh-mint glow' },
			{ type: '🔧', text: 'HEN CLI now keeps session scrollback, adds random/r and crt/vibe commands, surfaces live-paused sort state, and gives empty filters direct recovery chips' },
			{ type: '🔧', text: 'Mobile command search now keeps a 16px focused input so iOS browsers do not zoom the page after tapping the search bar' },
            { type: '🔧', text: 'Network Health now shows a moving Chamber loader every time the room opens while live health data syncs' },
            { type: '🎨', text: 'The first-screen Continuity proof now leads with elapsed mainnet days, self-amendment count, and the documented upgrade record' },
            { type: '🔧', text: 'My Tezos now stays in the drawer instead of reserving homepage space with a persistent address tracker' },
            { type: '✨', text: 'Share cards now use wider social-preview stat images, editable tweet text, optional @handle credit, and image-backed Network Moment sharing' },
            { type: '🎨', text: 'My Tezos now explains Ledger Flow with a compact transfer-map card before opening the account flow chamber' },
            { type: '🎨', text: 'Tezos L1 Governance footer links now wrap cleanly at the bottom of the Chamber panel on mobile' },
            { type: '🔧', text: 'Governance alerts now stay hidden during empty Proposal periods with no submitted proposal' },
            { type: '✨', text: 'Governance, Network Health, and Tezos Domains chambers now lead with phase, verdict, and urgency surfaces before the deeper metric tables' },
            { type: '🔧', text: 'Baker capacity math and help copy now use the current protocol delegation limit from Octez RPC with a visible fallback path' },
            { type: '✨', text: 'Clean Chamber URLs now hydrate the live room directly instead of bouncing through hash routes' },
            { type: '🎨', text: 'First-paint stat cards and leaderboard loads now use warm skeleton states instead of raw ellipses' },
            { type: '🔧', text: 'Ushuaia Protocol Anthology now separates the quiet DAL/PVM consensus from the real TezosAgora debates over sTEZ, signer readiness, and ecosystem process' },
            { type: '🔧', text: 'Protocol Anthology, governance data, widgets, share copy, and current-protocol fallbacks now reflect Ushuaia activating as Protocol 25' },
            { type: '🔧', text: 'The What is hot today strip now rotates quietly without pulling readers back up the page while they are browsing lower sections' },
            { type: '🎨', text: 'Mobile chamber cards now keep Tezos X and Tezos L1 Governance content left-aligned with the rest of the Chamber stack' },
        ]
    },
    {
        date: '2026-06-29',
        entries: [
            { type: '🔧', text: 'L1 Governance chamber-card countdowns now tick live on the dashboard instead of waiting for the next card refresh' },
            { type: '✨', text: 'Command search now resolves baker names from active leaderboard data and opens native account, contract, operation, and block views for pasted chain objects' },
            { type: '✨', text: 'The first screen now promotes Tezos continuity proof, adds tap-to-explain hero metric pills, and turns the What is hot today island into a compact scrolling live strip for non-obvious daily signals' },
            { type: '🎨', text: 'The New to Tezos start console now lives near the bottom of the dashboard with more breathing room from the sections above it' },
        ]
    },
    {
        date: '2026-06-28',
        entries: [
            { type: '✨', text: 'Chamber time labels now tick live, including L1 Governance activation and proposal countdowns plus Tezos Domains age, auction, offer, and drop timers' },
            { type: '🎨', text: 'Tezos Domains now explains why the featured name is featured, labels event types, flags overdue settlements, and separates aspirational sell-wall asks' },
            { type: '✨', text: 'Ledger Flow now opens with one-tap live examples so the account map has an immediate starting point even before a wallet is pasted' },
            { type: '🎨', text: 'The Network Health entry-card live tape now keeps transfer method, amount, and age columns readable on desktop and mobile' },
            { type: '✨', text: 'Tezos Domains search now checks individual .tez names for availability, ownership, offers, auctions, and recent activity before sending users to the dApp' },
            { type: '🔧', text: 'The command bar now discovers Tezos Domains through /domains, names, identity, and direct .tez searches' },
            { type: '✨', text: 'Tezos Domains now has a full-width bottom Chamber strip with /domains/ access, fresh .tez activity, auctions, offers, and expiring-name pressure' },
            { type: '🔧', text: 'My Tezos now accepts Tezos Domains subdomains like skllz.hack.tez in the drawer and direct account links' },
        ]
    },
    {
        date: '2026-06-26',
        entries: [
            { type: '⚡', text: 'HEN grid and profile thumbnails now try OBJKT media CDN URLs before live IPFS gateways, with the retired Cloudflare gateway removed' },
            { type: '⚡', text: 'HEN now eager-loads the first two desktop rows of artwork so the opening grid scans faster on CDN thumbnails' },
            { type: '🎨', text: 'HEN mobile now starts with filters and wallet controls collapsed behind one Filters toggle so artwork lands closer to the fold' },
            { type: '✨', text: 'HEN first-time visitors now get a dismissible hint that points them toward For Sale filtering and wallet-owned flags' },
            { type: '🔧', text: 'HEN saved filters no longer silently cap favorites, and loading thumbnails hide alt-text bleed under source badges' },
            { type: '✨', text: 'HEN mode now has a persistent collector filter bar for for-sale pieces, price, search, editions, sort, saved pieces, hide-owned, and shuffle' },
            { type: '✨', text: 'HEN cards now show thumbnail price pills, saved hearts, clearer listed hierarchy, and stronger keyboard access' },
            { type: '✨', text: 'HEN expanded NFT views now lead with a collect CTA, market stats, creator context, copy sharing, and X sharing' },
            { type: '🎨', text: 'HEN wallet and OBJKT profile panels now surface avatars, descriptions, recent acquisition thumbnails, collection logos, and artist-mode headers' },
            { type: '🔧', text: 'HEN mode now disables live prepend outside newest sort, stops thumbnail shimmer after load, trims long sessions, and respects reduced-motion for overlay effects' },
            { type: '✨', text: 'HEN mode now opens as a live Teia + OBJKT feed, with CLI and header filters for all, Teia-only, or OBJKT-only collecting' },
            { type: '✨', text: 'HEN mode collecting setup now remembers source preference and adds CLI price, edition, wallet-owned, and filter status controls while new mints appear at the top automatically' },
            { type: '✨', text: 'HEN mode now starts from My Tezos, supports Octez.Connect or .tez address input, and keeps saved address history in sync' },
            { type: '✨', text: 'OBJKT collector and creator profile stats now live inside HEN mode, with owned, created, marketplace, and lifetime totals beside the live feed' },
            { type: '🔧', text: 'HEN NFT images now retry failed IPFS loads across fallback gateways on a periodic backoff instead of staying blank' },
            { type: '🔧', text: 'HEN wallet connect now preloads Octez.Connect, keeps wallet pairing overlays above HEN mode, and recovers from prompts that never answer' },
            { type: '🔧', text: 'Closing HEN mode now removes the direct-load blackout and restores the main Tezos Systems dashboard' },
            { type: '🔧', text: 'The top cycle progress chip now opens Network Health so cycle timing leads straight to live block context' },
            { type: '🎨', text: 'Tezos X Governance now keeps active proposal chips clear of the title lane when paired beside Tezos X' },
        ]
    },
    {
        date: '2026-06-25',
        entries: [
            { type: '🎨', text: 'Tezos X now spaces its TVL, metrics, and live transaction tape cleanly when Tezos X Governance is active beside it' },
            { type: '🔧', text: 'Price Intelligence now stays hidden during automatic refreshes unless you selected it from Explore or opened #price directly' },
        ]
    },
    {
        date: '2026-06-24',
        entries: [
            { type: '🔧', text: 'Ledger Flow and Protocol Anthology camera buttons now sanitize their share clones so screenshots open reliably' },
        ]
    },
    {
        date: '2026-06-23',
        entries: [
            { type: '🎨', text: 'Ledger Flow card labels now color sent pink and first-in gold to match the diagram legend' },
            { type: '✨', text: 'TzSafe Recovery now lives in the corner gift tray and Explore menu as the legacy KT1 multisig migration path for the community fork' },
            { type: '🔧', text: 'Playwright smoke and OG tooling now share one Chrome launcher with system-browser fallback so missing bundled Chromium no longer interrupts local QA' },
            { type: '✨', text: 'Protocol Anthology now keeps Read full history controls clickable, adds full-story printing, and animates governance clash markers across the living archive' },
            { type: '🔧', text: 'Ledger Flow counterparty cards now fit their labels and use My Tezos account links with compact TzKT pills throughout the diagram and selected path' },
            { type: '🎨', text: 'Ledger Flow and Protocol Anthology Chamber cards now reserve real footer space so their rails, controls, and Open actions no longer collide' },
            { type: '🎨', text: 'Mobile now scales the Tezos Systems wordmark wider across the header so it lines up more closely with the panels below' },
            { type: '🎨', text: 'The desktop uptime badge now hugs the uptime label while keeping compact two-digit number slots stable' },
            { type: '✨', text: 'Ledger Flow is now a Chamber for mapping sent, received, and first-funding account transfer paths with amount-weighted lines, with My Tezos linking saved addresses straight into it' },
            { type: '🎨', text: 'Mobile now keeps the Running on Tallinn chip beside the uptime pill with matching compact header styling' },
            { type: '🎨', text: 'The header uptime badge now uses a tighter fixed uptime slot so the visible separators read like two spaces' },
            { type: '🎨', text: 'The header uptime badge now anchors the since marker while keeping two-space visual separators' },
            { type: '🎨', text: 'The header uptime proof now uses Aurora teal-to-violet colors and theme-matched title, uptime, and stat pill palettes' },
            { type: '🔧', text: 'The command bar now labels wallet and .tez searches clearly and routes KT1 starter searches to contracts instead of bakers' },
            { type: '🎨', text: 'Mobile now gives the cycle number more room beside the gift tray' },
            { type: '🎨', text: 'Mobile now keeps the gift tray in the top-left price row while centering the Tezos Systems title stack' },
            { type: '🔧', text: 'Price Intelligence deep links now open even when live cycle metadata is slow to answer' },
            { type: '🔧', text: 'The first-visit tour now follows all eight steps cleanly after the larger Chambers and Loop Console layouts on desktop and mobile' },
            { type: '🎨', text: 'The header uptime proof now sits as a compact square-edged badge directly under Tezos Systems while the stat pills stay right-aligned' },
            { type: '🎨', text: 'The former fork and outage proof badges are gone from the top header so elapsed mainnet age can read as one small history pill' },
            { type: '✨', text: 'The header uptime stat pills now open their own all-time history charts' },
            { type: '🎨', text: 'The tiny HEN and ctez corner launchers now live inside one gift tray that expands downward for current and future quick tools' },
        ]
    },
    {
        date: '2026-06-22',
        entries: [
            { type: '✨', text: 'Governance Alert now appears only during live voting windows with saved-baker vote checks, RSS access, and optional browser reminders' },
            { type: '⚡', text: 'Share and widget loops now add tracked Tezos Systems links, widget attribution, and GoatCounter events for share, governance, and embed-builder actions' },
            { type: '🔧', text: 'The AI plugin manifest now matches the actual freshness model and September 17, 2018 mainnet launch date' },
            { type: '🎨', text: 'Historical Data now has a direct #history copy link and share copy that points people back into the live chart surface' },
            { type: '🎨', text: 'Baker Report Card share copy now speaks directly to bakers and delegators without changing the existing scoring model' },
            { type: '🔧', text: 'Bubblegum now starts with visible drifting bubbles instead of waiting for off-screen bubbles to rise into view' },
            { type: '🔧', text: 'Chamber loading bars now animate in place so mobile rooms stay inside the viewport while data syncs' },
            { type: '🎨', text: 'The header uptime live signals now sit in larger individual pills for easier scanning' },
            { type: '🔧', text: 'The header uptime counter now keeps a fixed-width slot so minute changes do not nudge nearby network metrics' },
            { type: '🔧', text: 'Need Help now walks through the current uptime proof, block ticker, command bar, Chambers, My Tezos, Loop Console, Explore, and Settings surfaces with mobile-safe tour placement' },
        ]
    },
    {
        date: '2026-06-21',
        entries: [
            { type: '✨', text: 'Protocol Anthology now opens with a curator desk, archive evidence, featured long reads, and era shelves that route into real protocol histories' },
            { type: '🎨', text: 'The header history rail now stands out with a large elapsed-mainnet counter and protocol-continuity context' },
            { type: '🔧', text: 'Tezos X Governance mobile Chamber cards now keep footer controls clear of live proposal content' },
            { type: '🔧', text: 'First-visit help now centers the command bar and stays optional, with search examples for early entrants and easy dismissal for returning users' },
            { type: '🎨', text: 'The Tezos Loop Console now doubles as a search recipe guide with wallet, baker, contract, governance, NFT, and market examples' },
            { type: '🔧', text: 'Protocol History Chamber now exposes View Timeline and View Impact controls at the top of the anthology instead of burying them below the timeline' },
            { type: '✨', text: 'The header uptime rail now decrypt-shuffles changed values for 1.5 seconds and opens Historical Data when clicked' },
            { type: '🎨', text: 'The header history rail now starts with elapsed mainnet age, then protocol-continuity context and live stats' },
            { type: '🎨', text: 'The front-page uptime proof is now a borderless header rail instead of a large continuity card' },
            { type: '🎨', text: 'Protocol-continuity context now sits beside the Tezos Systems identity with live bakers, finality, staked share, and issuance before the command bar' },
            { type: '🎨', text: 'The duplicate recruit cards and footer aura prompt are now one Tezos Loop Console with persona lanes, command-bar seeds, and direct next-step routes' },
            { type: '🎨', text: 'Protocol History now appears in Chambers as a Protocol Anthology card with current chapter, lore, impact, memory, and recent protocol spines' },
            { type: '🎨', text: 'The live block ticker and Network Health entry card are clean again, with uptime and zero-outage proof moved into a dedicated Continuity Proof panel inside the Network Health Chamber' },
            { type: '🎨', text: 'The command deck is now pure search, with the Running on Tallinn header chip launching Protocol History instead of repeating protocol copy above the bar' },
            { type: '✨', text: 'Protocol History now opens current-first from Tallinn and folds backward through prior protocol eras inside its Chamber' },
            { type: '🔧', text: 'Active search now transforms the page into a focused retrieval mode so Chambers recede behind the command surface instead of overlapping it' },
        ]
    },
    {
        date: '2026-06-20',
        entries: [
            { type: '✨', text: 'Protocol History is now a full Chamber with the timeline, protocol lore, sharing, and impact views preserved behind #protocol-history' },
            { type: '✨', text: 'The front page now opens with a command deck: Running on Tallinn, live block ticker, primary search, Chambers, and persona loops before the protocol archive' },
            { type: '✨', text: 'The command bar now treats My Tezos as a retrieval surface for wallets, .tez names, bakers, Chambers, protocol lore, and dashboard commands' },
            { type: '✨', text: 'The living uptime panel now shows live annual issuance beside bakers, finality, and staked share' },
            { type: '✨', text: 'The live block ticker now shows the latest baker Octez version between Health and Attested so upgrade readiness is visible at a glance' },
            { type: '✨', text: 'Tezos vs Other Chains now opens with a standing summary for where Tezos, Ethereum, Solana, Cardano, and Algorand each lead or lag' },
        ]
    },
    {
        date: '2026-06-19',
        entries: [
            { type: '✨', text: 'Network Context chips, header links, and ranked cards now open the matching My Tezos, price, staking, governance, NFT, whale, history, and health features' },
            { type: '⚡', text: 'My Tezos address refresh now overlaps operator-status checks with the rest of the drawer brief so address switches publish faster' },
            { type: '🎨', text: 'The tz4 Adoption and Liquidity Baking cards now share the same compact Chambers row height so their edges line up cleanly' },
            { type: '🎨', text: 'The Liquidity Baking monitor card now keeps its latest baker vote tape beside the EMA summary so the Chambers row stays compact' },
            { type: '✨', text: 'The Liquidity Baking monitor card now shows a compact live tape of the latest baker ON, OFF, and PASS toggle votes' },
            { type: '🎨', text: 'Historical Data now shows a compact quiet-state explanation when governance participation has no ballot samples instead of leaving an empty chart panel' },
            { type: '✨', text: 'Your Tezos Story now reads like a personal Tezos dossier with identity, archetype, milestones, protocol-era trail, and a live next-signal panel' },
            { type: '✨', text: 'Network Context now ranks daily signals as personalized cards using baker, portfolio, staking, governance, collector, and creator focus chips' },
            { type: '🔧', text: 'My Tezos now colors baker Octez versions yellow when they trail the latest observed release and red when they are a major line behind' },
            { type: '✨', text: 'My Tezos now shows the TzKT-reported Octez version for bakers in the live signal and My Baker stats' },
            { type: '✨', text: 'Network Health now tracks TzKT-reported Octez baker versions by baking power and flags the largest bakers not on the latest observed release' },
            { type: '🔧', text: 'Consensus Lens now uses the latest complete Teztale consensus sample for quorum timing and labels newer heads that are still collecting attestation data' },
            { type: '✨', text: 'Network Health now adds a Teztale-powered Consensus Lens for quorum timing, validation delay, source count, and simple operations reporting with Nomadic Labs credit' },
            { type: '🔧', text: 'Tezos X Governance now says No Proposal during quiet L2 periods instead of using track jargon on the front card' },
            { type: '🔧', text: 'Embed Widgets now share the dashboard theme, endpoint, retry, cache, and catalog runtime, with Combo Strip options for head freshness and tz4 power adoption' },
            { type: '✨', text: 'Historical Data now opens with a captured-signal digest for tz4 power, staking, Liquidity Baking, market, Network Health, Tezos X, and governance-period history' },
            { type: '✨', text: 'Network Health now monitors TzKT cyclic cycle-time drift so unusually slow or fast cycles are visible in the Health chamber' },
            { type: '✨', text: 'Staking APY, delegated stake, total burned, and baking power cards now get sparkline history and direct chart controls from expanded Supabase rows' },
            { type: '🔧', text: 'Daily Briefing price copy now uses live CoinGecko 24-hour movement and refreshes same-cycle cache when market conditions change' },
            { type: '✨', text: 'A live block ticker now sits as its own island between Current Protocol and Chambers with latest block, compact baker names, stable-width health telemetry, and a clean whole-line transition' },
            { type: '🎨', text: 'Front-page panel borders now sit softer at rest while Chamber cards keep a sharper colored edge on hover' },
            { type: '🎨', text: 'The aurora title now keeps the same slow color-shift treatment on desktop and mobile even when global motion settings are conservative' },
            { type: '🎨', text: 'The footer now has a playful Tezos aura checkpoint that routes bottom-scrollers into widgets, My Tezos, HEN, the Chamber, or price intel' },
            { type: '🎨', text: 'Footer attribution and resource links now sit in a tighter balanced layout with clearer hierarchy and calmer build metadata' },
            { type: '🎨', text: 'Footer chamber links now expose every public Chamber route while the Tez Capital RPC credit gets a little more breathing room' },
        ]
    },
    {
        date: '2026-06-18',
        entries: [
            { type: '✨', text: 'Chamber stats buttons now open the matching historical series for Network Health, LB EMA, Tezos X TVL, L1 governance participation, and tz4 power adoption' },
            { type: '✨', text: 'The History modal now charts expanded Supabase fields including total staked, stake APY, tz4 power, protocol issuance, and Liquidity Baking EMA' },
            { type: '✨', text: 'The History modal now includes Chamber history charts for market, Network Health, Tezos X, and governance-period snapshots from Supabase' },
            { type: '🔧', text: 'Supabase history capture now has a freshness check and visible capture-status strip for global and Chamber domain tables' },
            { type: '⚡', text: 'GitHub Actions workflows now use Node 24-era action pins for data collection, backfill, and generated governance refreshes' },
            { type: '⚡', text: 'A manual Supabase backfill workflow can now repair older history rows from timestamped TzKT statistics and archival Octez issuance state' },
            { type: '⚡', text: 'A 30-minute chamber history collector now snapshots market, Network Health, Tezos X, and L1 governance-period state into Supabase domain tables' },
            { type: '⚡', text: 'Historical capture now has a tracked Supabase migration for expanded staking, Liquidity Baking, tz4 power, market, health, governance, and Tezos X history fields' },
            { type: '🎨', text: 'Chamber card stats controls now sit at the bottom of the vertical icon rail below share, direct-link, and info actions' },
            { type: '🎨', text: 'The L1 governance room is now labeled Tezos L1 Governance, while the Tezos X Governance card explicitly notes that it is L2 Governance' },
        ]
    },
    {
        date: '2026-06-17',
        entries: [
            { type: '🔧', text: 'My Tezos wallet disconnect now clears locally if Octez.Connect does not answer, so the drawer no longer gets stuck on a disconnecting message' },
            { type: '🔧', text: 'My Tezos now refreshes the brief, rewards, header, and baker stat grid together when the drawer opens' },
            { type: '🔧', text: 'Mobile Liquidity Baking baker links now wrap instead of clipping inside narrow vote tables' },
            { type: '🔧', text: 'The top price bar once again shows the XTZ 24-hour change beside the live price' },
            { type: '🔧', text: 'Full protocol timeline sharing now attaches to the upgrade header when the older badge rail is absent' },
            { type: '🔧', text: 'The build footer keeps its latest-main slot visible even when GitHub rate-limits the live commit lookup' },
            { type: '🔧', text: 'First-visit tour copy now matches the current 13-theme picker' },
            { type: '🔧', text: 'Smoke coverage now lists suites from the executable catalog and clicks more share-photo buttons across leaderboard, protocol history, and share-action surfaces' },
        ]
    },
    {
        date: '2026-06-16',
        entries: [
            { type: '🎨', text: 'Current Protocol no longer shows the compact Chamber prompt; Adoption runway context now lives on the wider Chamber card with activation timing' },
            { type: '🎨', text: 'Chamber card share images now include the visible Chamber panel snapshot with live summary rows instead of only a bare headline and value' },
            { type: '🎨', text: 'Every Chamber card now gets consistent SVG share and info controls, including late-rendered Tezos X, governance, and Chamber entry cards' },
            { type: '🎨', text: 'Chamber card controls now stack vertically so camera, direct-link, and info icons stay clear of live preview rows' },
            { type: '🔧', text: 'tz4 Adoption now clears stale modal rows on reopen so refreshed content and the live timer start together' },
            { type: '🎨', text: 'The Chamber now explains quiet governance states with a top-level Now panel, latest vote receipt, next milestone, and failed-vote memory instead of leaving no-ballot periods feeling empty' },
            { type: '🔧', text: 'My Tezos baker signal now refreshes live while the drawer is open so resolved attestation issues clear without a manual reload' },
            { type: '🎨', text: 'Front-page Chamber cards now use denser rows, tighter mobile previews, and cleaner utility-control spacing' },
            { type: '✨', text: 'ctez End of Life now previews the selected oven close plan and submits burn plus withdraw legs in one Octez.Connect wallet batch when both are needed' },
            { type: '🎨', text: 'ctez End of Life now uses native Tezos.Systems chamber styling with live recovery panels, mono plan rows, and community reference links' },
            { type: '🎨', text: 'My Tezos wallet and manual address actions now use clearer labels so the drawer no longer presents two similar connect buttons' },
            { type: '🎨', text: 'ctez End of Life now stays out of default Chambers and opens from Explore or the tiny top-left ctez launcher' },
            { type: '🎨', text: 'ctez Recovery now mirrors the retired app with a calmer My Ovens summary, oven rows, and detail cards while keeping automatic wallet detection' },
            { type: '🎨', text: 'ctez Recovery now detects owned ovens automatically and hides manual recovery steps from users' },
        ]
    },
    {
        date: '2026-06-15',
        entries: [
            { type: '🎨', text: 'ctez Recovery was added to Chambers as a focused old-oven recovery surface with direct access from the dashboard' },
            { type: '🔧', text: 'Octez.Connect wallet loading now uses a CSP-safe prewarmed ESM bundle so My Tezos and ctez wallet actions can open the dApp client' },
            { type: '🎨', text: 'Current Protocol now shows only a compact Chamber signal while detailed governance progress stays inside The Chamber' },
            { type: '🔧', text: 'My Tezos baker signal now ignores nonzero-round baking rights and shows a back-online state as soon as fresh attestations are realized' },
            { type: '✨', text: 'ctez Recovery supports Octez.Connect wallet requests for mint_or_burn and withdraw oven operations' },
            { type: '✨', text: 'My Tezos now has an Octez.Connect wallet path that syncs the connected account into the drawer without removing manual address entry' },
            { type: '✨', text: 'ctez Recovery joins Chambers with safety reminders for users recovering tez from old ctez ovens' },
            { type: '🔧', text: 'Governance lore now covers Ushuaia Adoption with DAL, rollup, sTEZ, and tz5 context so the live protocol refresh stays unblocked' },
            { type: '🔧', text: 'My Tezos smoke coverage now exercises regular delegators and mostly-staked user accounts, not only bakers' },
        ]
    },
    {
        date: '2026-06-14',
        entries: [
            { type: '🔧', text: 'My Tezos rewards now use personal staker reward rows and clearer baker missed-right labels' },
            { type: '🔧', text: 'Objkt profile reads now page past the 500-row API cap so large creator and collector wallets count correctly' },
            { type: '✨', text: 'My Tezos Story now shows compact Objkt creator stats and drops the governance-cycle line from the share card' },
            { type: '✨', text: 'My Tezos Story now includes a reverse .tez domain alias when one exists for the address' },
            { type: '✨', text: 'My Tezos Story now includes the number of NFTs an address has collected, using distinct Objkt-held assets' },
            { type: '🔧', text: 'NFT Profile collector collections now default to distinct asset counts instead of raw edition quantities for high-supply tokens' },
            { type: '🎨', text: 'Mobile landing theme cards now wrap into a two-column grid and stay inside the viewport' },
            { type: '🔧', text: 'Smoke tests now check public routes, widget pages, and the 404 screen for desktop/mobile formatting overflow' },
            { type: '🔧', text: 'The 404 screen now declares the Tezos Systems favicon like the other standalone pages' },
            { type: '✨', text: 'Direct account paths like /tz1... and /name.tez now resolve straight into My Tezos with stale saved addresses overridden' },
        ]
    },
    {
        date: '2026-06-13',
        entries: [
            { type: '🔧', text: 'My Tezos Story now attributes accepted protocol proposals to the actual injector instead of crediting a delegator for a proposal from their baker' },
            { type: '🔧', text: 'My Tezos address edits now save over a stale connected baker instead of copying the old address' },
            { type: '🔧', text: 'Tezos X now uses #tezosx and /tezosx/ as its primary direct links while legacy #tezlink still opens the chamber' },
            { type: '🔧', text: 'The L2 governance chamber is now labeled Tezos X Governance while preserving the existing #l2chamber direct link' },
            { type: '🔧', text: 'The L2 chamber is now labeled Tezos X across the dashboard card, modal, share route, and network copy' },
        ]
    },
    {
        date: '2026-06-12',
        entries: [
            { type: '🔧', text: 'Chamber open buttons now come from one app-shell template and sit in the same footer position across all live room cards' },
            { type: '🎨', text: 'Tezos X and tz4 chamber polish now keeps mobile TVL copy together, fills quiet direction cells, and lets holdout baker names wrap' },
            { type: '🎨', text: 'tz4 Adoption now shows visible monthly switch counts with reliable bar heights and expands First Movers to the top 10 bakers' },
            { type: '🎨', text: 'Chamber cards now use an in-flow freshness footer and keep live vote metrics, Tezos X titles, L2 timelines, and tz4 month bars readable across tablet and mobile widths' },
            { type: '🎨', text: 'Aurora title now uses the same shifting multicolor wordmark on desktop and mobile' },
            { type: '🎨', text: 'Chamber card controls now reserve a top-right lane so copy, share, info, and open buttons stay clear of live preview content' },
            { type: '🔧', text: 'Governance RSS now keeps active proposal names in historical feed items, lazy theme cache stamps are guarded, and Liquidity Baking block ranges stay compact' },
            { type: '✨', text: 'Each live chamber now has a public share route with its own title, description, canonical URL, and 1200x630 social card' },
            { type: '✨', text: 'The governance pipeline now publishes an RSS feed and refreshes Chamber routes, OG cards, and static compare pages on schedule' },
            { type: '⚡', text: 'Compare pages now ship crawlable static scoreboards and summaries before the live enhancement script hydrates them' },
            { type: '⚡', text: 'Inactive theme overrides now live in lazy-loaded theme CSS bundles instead of the initial render-blocking stylesheet' },
            { type: '⚡', text: 'TzKT request pacing now covers SEO landing pages, standalone compare pages, and TzKT-backed widgets in addition to the main dashboard' },
            { type: '⚡', text: 'Current governance-period reads now share a short-lived core snapshot and TzKT 429 Retry-After handling also understands HTTP-date headers' },
            { type: '⚡', text: 'Remaining TzKT-backed chamber helpers now share the core Retry-After-aware fetch path without the one-minute memory cache on live pollers' },
            { type: '✨', text: 'Proposal Intel now shows live Ushuaia context bullets covering DAL throughput, rollup PVM activation, and testnet-only staking/key trials' },
            { type: '🎨', text: 'Chamber freshness stamps turn amber when their source timestamp falls behind the expected refresh window' },
            { type: '🔧', text: 'Chamber freshness now rechecks from wall-clock time so failed refreshes can turn stale, while Network Health separates data freshness from block age' },
            { type: '🔧', text: 'First-time visitors now land on the live dashboard, production debug logs are gated, and Liquidity Baking forecast metrics use compact labels' },
            { type: '🔧', text: 'Network Health refresh now follows block pulses first, with the interval acting only as a stale-pulse fallback' },
            { type: '🎨', text: 'The Chamber live vote chips use shorter mid-width-safe labels, and tz4 Adoption stamps freshness from the chain head time' },
        ]
    },
    {
        date: '2026-06-11',
        entries: [
            { type: '🔧', text: 'The Chamber share image now exports a branded 1200x630 Tezos Systems frame with proposal, vote metrics, date, and direct link baked into the pixels' },
            { type: '🔧', text: 'Homepage and landing metadata now use search-oriented Tezos dashboard copy, and sitemap coverage now includes SEO pages plus widget endpoints' },
            { type: '🎨', text: 'Network Health now gives the bottom-left freshness stamp more room and uses slimmer block-status pills in the wide Chambers card' },
            { type: '🔧', text: 'Removed the Chambers Daily Signal strip so the live room cards lead the section directly' },
            { type: '✨', text: 'Chambers now add trust-layer intelligence across the six live rooms: proposal intel, gap analysis, track memory, period telemetry, L2 direction, LB drift, and tz4 momentum' },
            { type: '✨', text: 'Tezos X now includes 30-day direction, L1 rollup anchor metadata, gas oracle detail, and top-token holder rows inside the chamber' },
            { type: '✨', text: 'Liquidity Baking and tz4 Adoption now expose sampled forecast/history layers, vote-change or holdout feeds, and clearer operator momentum signals' },
            { type: '🎨', text: 'Cache-free chamber QA tightened the tz4 live preview spacing and keeps Liquidity Baking help popovers inside mobile and desktop viewports' },
            { type: '🎨', text: 'Tezos X Governance quiet-state chips now stay clear of the bottom-left freshness stamp' },
            { type: '🎨', text: 'Live chamber cards now show quiet UTC freshness stamps without crowding their direct-link and open controls' },
            { type: '🔧', text: 'Dashboard refresh now keeps shared feature safety wrappers available during manual and background refresh cycles' },
            { type: '🎨', text: 'Liquidity Baking EMA trend lines now auto-scale around the recent range, and Tezos X Governance card controls avoid crowding track chips' },
            { type: '🔧', text: 'Tezos X Governance period countdowns now advance from the current head block instead of sticking at rollover copy' },
            { type: '🔧', text: 'Network Health chamber card controls now keep camera, direct link, and info buttons in separate top-right slots' },
            { type: '🎨', text: 'Network Health and Liquidity Baking chamber cards now keep compact status rows inside the card frame at wide desktop sizes' },
            { type: '🎨', text: 'Chambers now render as three paired rows so wide cards keep their companion card instead of leaving visual gaps' },
            { type: '✨', text: 'The Chamber card and modal now show live proposal context, refresh every minute, expose vote sharing, and keep live vote data before process explainers' },
            { type: '🎨', text: 'Network Health, Tezos X, Tezos X Governance, Liquidity Baking, and tz4 cards now use clearer live tapes, meters, idle chips, and mobile-safe previews' },
            { type: '🔧', text: 'Chamber theme colors, vote labels, historical turnout bars, tz4 baker rows, and Liquidity Baking disabled-state semantics were tightened after a full chamber audit' },
            { type: '🎨', text: 'Aurora title now keeps its shifting multicolor treatment visible on desktop instead of reading as a mostly static blue wordmark' },
            { type: '⚡', text: 'TzKT API calls now pass through a browser-local queue capped at six request starts per second to avoid visitor-side 429 bursts' },
        ]
    },
    {
        date: '2026-06-10',
        entries: [
            { type: '🔧', text: 'Chambers grid now keeps Network Health with The Chamber, Tezos X with Tezos X Governance, and tz4 Adoption with LB Monitor' },
            { type: '✨', text: 'tz4 Adoption now uses a wide Chambers tile with latest baker switches, pending activations, and the full queue in the opened chamber' },
            { type: '✨', text: 'Tezos X Governance track tabs now show recent historical proposal submissions for FAST, SLOW, and Sequencer' },
            { type: '🔧', text: 'Network Health chamber refreshes now update block rows in place so the 6-second live feed stays smooth' },
            { type: '🔧', text: 'Tezos X Governance now discovers active contracts from TzKT, keeps empty proposal shells compact, and labels the quiet state IDLE' },
        ]
    },
    {
        date: '2026-06-09',
        entries: [
            { type: '✨', text: 'Tezos X Governance Chamber added with #l2chamber access plus FAST, SLOW, and Sequencer track status from live TzKT contract storage' },
        ]
    },
    {
        date: '2026-06-08',
        entries: [
            { type: '🔧', text: 'Social preview image generation now falls back to local Chrome when Playwright\'s bundled browser is unavailable' },
        ]
    },
    {
        date: '2026-06-07',
        entries: [
            { type: '✨', text: 'Tezos X Chamber added with atomic L2 TVL, transaction, gas, address, and protocol TVL data sourced from current Etherlink rails' },
            { type: '✨', text: 'Network Health now earns a double-width Chambers tile with a live 1,000+ XTZ activity tape' },
            { type: '🔧', text: 'The Chamber card now expands during active ballot periods and shows time left, quorum, Yay threshold, and ballot context' },
            { type: '🔧', text: 'Staking ratio and APY now match TzKT Proof-of-Stake totals across dashboard, widgets, and share surfaces' },
            { type: '🔧', text: 'Sparkline cards now end on the same latest live values shown by their dashboard tiles' },
        ]
    },
    {
        date: '2026-06-06',
        entries: [
            { type: '🎨', text: 'Mobile Chamber vote rows now keep baker, timestamp, choice, and turnout details in distinct readable lines' },
            { type: '✨', text: 'The Chamber now shows current-stage ballots in chronological order before the broader historical context' },
            { type: '✨', text: 'The Chamber now includes a full chronological governance vote log from Athens through the latest local vote history' },
            { type: '🔧', text: 'tz4 Adoption and Network Health chamber cards now expose direct #tz4 and #health link controls' },
            { type: '🔧', text: 'Network Health chamber freshness now ages from the head block timestamp so stalled blocks do not look freshly updated' },
            { type: '🔧', text: 'Liquidity Baking Monitor now refreshes on the 6-second block cadence while open' },
            { type: '🎨', text: 'Mobile landing, upgrade proof, and chamber headings now use stronger solid contrast for Brave/WebKit rendering' },
            { type: '✨', text: 'Network Health now shows a compact My Tezos baker summary when a baker is saved' },
            { type: '🔧', text: 'First-visit dashboards now show the protocol panel plus a default Chambers section, with Network Stats hidden until enabled from Explore' },
            { type: '🔧', text: 'The Chamber, Liquidity Baking, tz4 Adoption, and Network Health now share one Chambers launcher toggle instead of separate Explore rows' },
            { type: '✨', text: 'Network Health is now an expandable #health chamber with live block cadence, round, missed attestation, and missed block detail' },
            { type: '🔧', text: 'The Chamber card keeps direct #chamber access while Explore now treats all chambers as one feature' },
        ]
    },
    {
        date: '2026-06-05',
        entries: [
            { type: '🔧', text: 'My Tezos baker capacity now shows over-delegation above 100% with signed free capacity instead of clamping to 100% and 0 free' },
            { type: '✨', text: 'My Tezos now gives bakers a top-line operator signal with next block ETA, fresh block/attestation health, and prominent DAL status' },
        ]
    },
    {
        date: '2026-06-04',
        entries: [
            { type: '✨', text: 'tz4 Adoption Chamber added with direct #tz4 access, your-baker status, pending switches, and first-mover timing' },
            { type: '🔧', text: 'Dead-code cleanup removed the disabled mobile tabs subsystem and stale helper exports without changing active dashboard flows' },
            { type: '⚡', text: 'Historical charts now paint 30d, 90d, and all-time views faster with bounded render points and coarse long-range ticks' },
            { type: '🎨', text: 'Governance vote panels no longer repeat quorum and supermajority status below the ballot breakdown' },
            { type: '🎨', text: 'Visit streak notifications now follow the active theme and pop in with a brighter spring entrance' },
            { type: '🎨', text: 'Governance vote panels now put the Chamber summary at the top-left, remove the old time bar, and avoid duplicate path metrics' },
            { type: '🎨', text: 'Desktop live-governance prompts now sit centered with compact time, quorum, supermajority, and ballot context' },
            { type: '🎨', text: 'Mobile live-governance prompts now keep the Chamber action compact instead of squeezing copy into vertical columns' },
            { type: '🎨', text: 'Since-last-visit popups now inherit the active theme instead of falling back to Matrix-style green chrome' },
        ]
    },
    {
        date: '2026-06-03',
        entries: [
            { type: '🎨', text: 'The compact Chamber prompt no longer repeats the vote-panel countdown, leaving more room for vote context' },
            { type: '✨', text: 'My Tezos now shows bakers their latest delegators and stakers from the last 14 days' },
            { type: '🎨', text: 'The active governance Chamber prompt now sits inside the live vote panel instead of repeating as a top-page banner' },
            { type: '✨', text: 'Per-card history charts now open on 30 days and can redraw at 7d, 30d, 90d, or all-time ranges' },
            { type: '🔧', text: 'Pre-commit now guards README sync when staged changes touch documented tooling, hook, theme, cache, route, widget, or app-shell behavior' },
            { type: '🔧', text: 'README and site metadata now agree with the current 13-theme, 9000-port, npm-tooling, smoke-test, hook, and cache-versioning setup' },
            { type: '🔧', text: 'Smoke testing now includes portable CLI suites plus app-shell checks for service worker, cache stamps, version metadata, manifest, icons, and routes' },
            { type: '🔧', text: 'Project setup now keeps the npm lockfile available so fresh clones can use reproducible npm ci tooling with the shared hook wrapper' },
            { type: '🎨', text: 'Liquidity Baking protocol-history lore now starts collapsed behind an arrow so live status stays front and center' },
            { type: '🎨', text: 'Dashboard card values are now slightly smaller across themes so sparklines have more room to breathe' },
            { type: '✨', text: 'Expanded Chamber and Liquidity Baking panels now show their direct links in the footer for easy bookmarking' },
            { type: '✨', text: 'The Chamber now explains the governance process and shows start/end dates plus duration for each dated stage' },
            { type: '🔧', text: 'Direct #lb and #chamber visits now skip onboarding without consuming the first root-site landing visit' },
            { type: '🎨', text: 'The Chamber phase tracker now uses arrowed connectors on desktop and mobile instead of stray dash marks' },
            { type: '✨', text: 'Liquidity Baking dashboard now explains LB with contextual tooltips and protocol-history lore from Granada, Ithaca, and Jakarta' },
            { type: '✨', text: 'Direct links now open The Chamber and land on the Liquidity Baking dashboard tile' },
        ]
    },
    {
        date: '2026-06-02',
        entries: [
            { type: '🔧', text: 'Live vote tally now reads early-window low turnout as on-track for the deadline instead of flashing a quorum warning' },
            { type: '🔧', text: 'The Chamber now shows the active proposal name (e.g. Ushuaia) instead of a raw hash while a vote is live' },
            { type: '⚡', text: 'Live vote tally now uses the cached, rate-limit-resilient data path so it survives TzKT 429s' },
            { type: '🔧', text: 'Governance participation now comes from a single canonical source to avoid mismatched numbers' },
            { type: '🎨', text: 'Chain comparison now sits below the live network stats so on-chain proof leads' },
            { type: '🔧', text: 'Consensus finality copy now consistently reads ~12s (final after 2 blocks)' },
            { type: '🔧', text: 'Governance banner is now keyboard-accessible (Enter/Space) and screen-reader labeled' },
            { type: '🔧', text: 'Share modals now sanitize picker text, clean up failed captures, and render reliably across mobile and newer themes' },
            { type: '🔧', text: 'State of Tezos snapshots now resolve active proposal names and current XTZ price correctly' },
            { type: '🔧', text: 'Protocol timeline now falls back to local governance metadata and expires old browser protocol caches' },
        ]
    },
    {
        date: '2026-06-01',
        entries: [
            { type: '✨', text: 'Liquidity Baking Monitor added with live EMA status, recent block votes, and baker latest-vote filters' },
            { type: '✨', text: 'Liquidity Baking Monitor now auto-refreshes while open and links baker names to Tezos.Systems and TzKT' },
            { type: '🎨', text: 'Liquidity Baking Monitor visual treatment softened with a cleaner Tezos.Systems header and calmer panels' },
            { type: '🔧', text: 'Liquidity Baking EMA status now explains the 50% disable threshold instead of showing the raw protocol accumulator' },
            { type: '🎨', text: 'Liquidity Baking live refresh now updates dials and rows in place instead of repainting the whole monitor' },
            { type: '🔧', text: 'Liquidity Baking dashboard card EMA now refreshes every minute while the page is visible' },
            { type: '🔧', text: 'My Baker lookup now shows the baker latest Liquidity Baking toggle vote from their most recent block' },
            { type: '🔧', text: 'Issuance card now excludes Liquidity Baking when the LB subsidy is disabled and labels LB as 0%' },
            { type: '🔧', text: 'Issuance references, exports, landing stats, and historical snapshots now reflect whether the Liquidity Baking subsidy is active' },
        ]
    },
    {
        date: '2026-05-26',
        entries: [
            { type: '🔧', text: 'Baker count and tz4 adoption now use current baking-power bakers and active consensus keys, matching All Bakers Attest activation math' },
        ]
    },
    {
        date: '2026-05-23',
        entries: [
            { type: '🔧', text: 'All-time history charts now page through Supabase results instead of stopping after the first 1,000 snapshots' },
        ]
    },
    {
        date: '2026-05-20',
        entries: [
            { type: '🔧', text: 'Staking ratio now counts XTZ still frozen in staking until unstakes finalize, and historical deltas use percentage points' },
        ]
    },
    {
        date: '2026-05-18',
        entries: [
            { type: '🔧', text: 'Testing/Cooldown governance now shows completed Exploration results without pretending a live ballot is still open' },
        ]
    },
    {
        date: '2026-05-16',
        entries: [
            { type: '🔧', text: 'Comparison share cards now reuse the same screenshot module instance as dashboard and card sharing' },
            { type: '🔧', text: 'HEN mode startup no longer uses document.write, removing the browser warning on direct HEN links' },
            { type: '🔧', text: 'User-facing launch-date copy now uses Sep 17, 2018 consistently across uptime, schema, and share templates' },
            { type: '🔧', text: 'Static and smoke tests now guard more individual feature workflows from regressing' },
            { type: '✨', text: 'Economy now includes Baking Power and Staker + Delegator Accounts tiles for consensus weight and staking participation' },
        ]
    },
    {
        date: '2026-05-15',
        entries: [
            { type: '✨', text: 'Network Activity and Ecosystem now include New Accounts and Active Contracts cards for fresher usage signals' },
        ]
    },
    {
        date: '2026-05-14',
        entries: [
            { type: '🎨', text: 'Active governance spotlight now uses its empty right side for a compact five-stage process rail and live Chamber summary stats' },
            { type: '🔧', text: 'My Tezos baker vote status now reads current TzKT voter rows directly and reports live governance participation correctly' },
        ]
    },
    {
        date: '2026-05-13',
        entries: [
            { type: '✨', text: 'Tiny HEN launcher added to the top-left corner for immediate live art mode access' },
            { type: '🔧', text: 'HEN mode close control now exits the gallery directly' },
        ]
    },
    {
        date: '2026-05-12',
        entries: [
            { type: '✨', text: 'Active Exploration and Promotion votes now take center stage with a larger front-page governance spotlight' },
            { type: '🎨', text: 'Governance vote spotlight now has tighter visual polish and compact emoji cues for ballots, quorum, and supermajority' },
            { type: '🔧', text: 'Upgrade Clock vote details stay visible during active governance so quorum and supermajority context is easier to find' },
        ]
    },
    {
        date: '2026-05-06',
        entries: [
            { type: '🔧', text: 'Share tweet templates now cover Network Health, use live stat values, and avoid stale comparison claims' },
            { type: '⚡', text: 'Governance data now has one refresh command that updates vote history and stale-data audit artifacts before commits' },
            { type: '🔧', text: 'Protocol timeline highlights now read from protocol-data lore instead of duplicate hardcoded JavaScript maps' },
            { type: '🔧', text: 'Live governance cards now resolve active proposal epochs from TzKT and normalize Yay/Nay/Pass vote statuses' },
            { type: '🔧', text: 'The Chamber historical context now uses local governance vote history and includes every failed exploration and promotion vote' },
            { type: '✨', text: 'The Chamber now shows a 20-row governance vote view with passed, active, and failed period outcomes' },
        ]
    },
    {
        date: '2026-05-05',
        entries: [
            { type: '🔧', text: 'The Chamber historical context now loads recent governance votes from TzKT and protocol-data instead of hardcoded labels' },
            { type: '🔧', text: 'The Chamber now pins and restores page scroll while its modal is open so wheel gestures stay inside the war room' },
            { type: '🎨', text: 'The Chamber motion now uses calmer breathing glows and gentler panel animations' },
            { type: '🔧', text: 'Historical Context now lists recent previous governance votes newest first' },
            { type: '🔧', text: 'The Chamber modal now keeps scrolling inside the war room instead of moving the page behind it' },
        ]
    },
    {
        date: '2026-05-02',
        entries: [
            { type: '✨', text: 'Network Health card added to Consensus with last 5 block attestation power and 24h/7d/31d health windows' },
            { type: '✨', text: 'Explore launcher groups tools by goal with direct-link copy buttons for major features' },
            { type: '🎨', text: 'Clean theme contrast pass for uptime clock, comparison cards, share picker, and onboarding surfaces' },
            { type: '🔧', text: 'Widget Gallery demoted into a hidden builder-led embed utility so raw widget endpoints no longer occupy the default dashboard' },
            { type: '🔧', text: 'First-visit tour now starts from a non-blocking prompt instead of covering the dashboard immediately' },
            { type: '🔧', text: 'Deep links now reveal and scroll to calculator, comparison, leaderboard, whales, giants, NFTs, price intel, and widgets more reliably' },
            { type: '🔧', text: 'Smoke tests now cover the Explore launcher, copy-link controls, Clean theme contrast, widget gallery, and the gentler tour prompt' },
        ]
    },
    {
        date: '2026-05-01',
        entries: [
            { type: '✨', text: 'Footer version sanity check — faint build marker now shows served build metadata plus latest GitHub main commit' },
            { type: '⚡', text: 'Service worker cache bumped and shell assets switched network-first so front-page JS and version metadata stay fresh' },
            { type: '🔧', text: 'Git version stamping made reproducible with tracked .githooks pre-commit setup and install-hooks script' },
            { type: '🔧', text: 'Price Intel toggle now opens immediately and gracefully handles slow live price data' },
            { type: '🎨', text: 'Theme variable aliases restored for dynamically injected feature panels and hover states' },
            { type: '⚡', text: 'Front-page CSS and app module paths now carry explicit cache-busting stamps' },
            { type: '🔧', text: 'Standalone baker-card and combo widgets no longer throw on load' },
            { type: '🔧', text: 'Fixed deep links for newer themes and comparison/calculator navigation' },
            { type: '🎨', text: 'Feature dropdown rows now keep long labels aligned without wrapping' },
            { type: '🎨', text: 'Data export choices and CSV labels now use clearer formatting' },
            { type: '🎨', text: 'Mobile QA pass tightened price-bar and widget builder layouts' },
            { type: '🎨', text: 'Mobile Stake and Bake shortcuts now stay grouped together in the price bar' },
            { type: '🔧', text: 'Keyboard shortcuts overlay now closes on outside click as well as keyboard input' },
            { type: '🔧', text: 'Added AGENTS.md repo map and maintenance rules for future agents' },
            { type: '🔧', text: 'Added repeatable QA checks for static assets, browser smoke flows, pages, and widgets' },
        ]
    },
    {
        date: '2026-03-09',
        entries: [
            { type: '✨', text: 'Smart header button — shows truncated address + pending rewards when connected' },
            { type: '✨', text: 'Blurred preview empty state — redacted stats teaser with "Connect to unlock" overlay' },
            { type: '✨', text: 'Keyboard shortcut — press M to toggle the My Tezos drawer' },
            { type: '✨', text: 'Copy-to-clipboard on address — Save button becomes Copy after connecting' },
            { type: '✨', text: 'Share My Stats button in drawer — one-click PNG + tweet export' },
            { type: '✨', text: 'Baker health grade in drawer — letter grade (A+ to F) from report card scoring' },
            { type: '✨', text: 'Historical rewards sparkline — per-cycle earnings trend chart in drawer' },
            { type: '✨', text: 'Non-baker conditional — CTA to delegate instead of empty baker fields' },
            { type: '✨', text: 'Multi-address support — save up to 10 addresses, switch between them instantly' },
            { type: '✨', text: 'Refresh/freshness indicator — last updated timestamp + manual refresh button in drawer' },
            { type: '✨', text: 'My Tezos drawer redesign — right-side slideout replaces the old inline My Baker section' },
            { type: '✨', text: 'Connected flow rebuilt inside drawer: rewards tracker → baker stats → tabbed Morning Brief → Network Context' },
            { type: '✨', text: 'New My Tezos mini-bar under the price bar — one-click reopen with address, balance, and baker status' },
            { type: '🔧', text: 'Removed standalone Daily Briefing card and Features toggles for My Tezos/Briefing; personalization now centralized in drawer UI' },
            { type: '✨', text: 'Governance Live Vote bar — full-width event indicator during active votes, click to open The Chamber directly' },
            { type: '✨', text: 'Phase-specific intensity: pulsing dot, green glow during exploration/promotion, amber during adoption' },
            { type: '🔧', text: 'Fixed 4 theme title colors (NERV, Abyss, Moss, Warzone) — were showing default gradient instead of theme accent' },
            { type: '🔧', text: 'Fixed Chamber modal scroll — content was cut off by overflow:hidden, now scrollable' },
            { type: '🔧', text: 'Fixed My Tezos "While you were away" showing full balance as delta on first visit' },
            { type: '🔒', text: 'XSS hardening — all TzKT API data (proposal names, baker aliases) now escaped before innerHTML injection' },
            { type: '🔒', text: 'Sparkline data guard — collector now aborts snapshot if critical fields are zero (prevents bad data points)' },
            { type: '🔧', text: 'Fixed sparkline tooltips showing 1969 dates — was reading chart index instead of actual timestamp' },
        ]
    },
    {
        date: '2026-03-08',
        entries: [
            { type: '✨', text: '3 new animated themes: Abyss (deep ocean bioluminescence), Moss (organic mycelium network), Warzone (military HUD radar)' },
            { type: '🎨', text: 'Theme picker redesign — grouped into ✦ Animated and ◆ Classic with tagline hints on hover' },
            { type: '🎨', text: 'Landing page updated to 12 themes with all new entries in the theme grid' },
            { type: '🎨', text: 'All themes upgraded to monochrome commitment — every theme now has total color identity' },
            { type: '🎨', text: 'Default renamed to Midnight — refined blue monochrome premium feel' },
            { type: '🎨', text: 'Void → purple monochrome, Signal → warm teal-green, NERV → orange monochrome' },
            { type: '🎨', text: 'Clean theme refined with Apple Finance aesthetic, better card shadows' },
            { type: '🎨', text: 'Component overrides added for all 12 themes — uptime clock, cards, modals, buttons' },
        ]
    },
    {
        date: '2026-03-02',
        entries: [
            { type: '✨', text: 'Governance moments — toast notifications for new proposals, period changes, and protocol activations' },
            { type: '✨', text: 'Baker vote status in My Tezos — shows whether your baker voted during active governance periods' },
            { type: '🔧', text: 'Dynamic upgrade count — all hardcoded "21 upgrades" now pulled live from TzKT protocols API' },
            { type: '🔧', text: 'UPGRADE_HIGHLIGHTS graceful fallback — unknown future protocols get auto-generated highlights instead of generic text' },
            { type: '🔧', text: 'Protocol timeline (PROTOCOL_ERAS) now auto-extends from TzKT for future upgrades' },
            { type: '🔧', text: 'Comparison page narrative and tweet templates use dynamic upgrade count' },
            { type: '🔧', text: 'Protocol data cached with 5-minute TTL to reduce redundant API calls' },
            { type: '✨', text: 'Vote tally breakdown during exploration/promotion — yay/nay/pass bars + supermajority progress' },
            { type: '✨', text: 'Proposal period upvote tracking — flags if baker has not upvoted any proposals' },
            { type: '✨', text: 'Time-weighted vote urgency — gentle reminder early, red alert when period ending' },
            { type: '✨', text: 'Quorum + supermajority context in My Tezos baker card during active votes' },
            { type: '✨', text: 'Proposal name shown in governance period change toasts' },
        ]
    },
    {
        date: '2026-02-28',
        entries: [
            { type: '🔧', text: 'Corrected ETH staking concentration copy: ~5–7 entities for 50% (Lido ~23%), not ~2' },
            { type: '🔧', text: 'Fixed Chain Comparison live Tezos values when Stats section is collapsed — staking and issuance now populate on initial load' },
            { type: '🔧', text: 'Comparison cards now treat 0 as a valid numeric value instead of rendering em dash' },
            { type: '🔧', text: 'Fixed clipboard copy on desktop — images now copy reliably (Promise-based ClipboardItem preserves user gesture)' },
        ]
    },
    {
        date: '2026-02-27',
        entries: [
            { type: '✨', text: 'Nav redesign — clean header: 👤 My Tezos | 🧩 Features | ⚙️ | Stake ↗ | Bake ↗' },
            { type: '✨', text: 'Living Uptime Clock — real-time ticking counter (2,720d+), block pulse with heartbeat animation, network status dot' },
            { type: '✨', text: 'Block updates via TzC RPC (eu.rpc.tez.capital) — real-time every 6s, dot turns red if stale >18s' },
            { type: '✨', text: 'Baker Report Card — shareable monthly performance summary with letter grades (A+ to F), rank, stats, PNG export' },
            { type: '🔧', text: 'Killed "Compare" button confusion — chain comparison is now a toggleable section ("Chains" in Features), defaults visible' },
            { type: '🔧', text: 'Features & Settings split into separate dropdowns (features toggle content, settings configure)' },
            { type: '🔧', text: 'My Baker section renamed to My Tezos — unified personalization branding' },
            { type: '🔧', text: 'Removed redundant badges for the Stake-o-meter, fork/outage proof claims, and duplicate days-live display' },
            { type: '🔧', text: 'Removed price bar network pulse indicator — uptime clock dot is the sole liveness indicator' },
            { type: '🔧', text: 'Fixed Last Cycle rewards showing "—" — updated to Tallinn-era TzKT field names' },
            { type: '🔧', text: 'Fixed Leaderboard toggle always appearing active when off' },
            { type: '🔧', text: 'Fixed header button spacing and Compare emoji rendering' },
            { type: '🎨', text: 'Uptime clock glass-morphism box with theme-aware colors (all 7 themes)' },
            { type: '🎨', text: 'Fixed-width counter digits — no more layout shift on tick' },
            { type: '🎨', text: 'My Tezos connected state: subtle inner glow instead of underline' },
            { type: '🎨', text: 'Tighter upgrade section proportions — reduced height, better column balance' },
        ]
    },
    {
        date: '2026-02-26',
        entries: [
            { type: '⚡', text: 'Chart.js now loads with defer — no longer blocks initial render' },
            { type: '⚡', text: 'Critical JS modules preloaded in parallel (modulepreload) — faster startup' },
            { type: '⚡', text: 'Sparkline refresh skipped when tab is backgrounded — fewer wasted API calls' },
            { type: '🔧', text: 'Protocol timeline tooltips now match theme after switching (no longer stale)' },
            { type: '✨', text: 'Offline mode — Service Worker caches the dashboard for instant loads and offline viewing' },
            { type: '✨', text: 'URL deep-linking — share links like #my-baker=tz1..., #compare, #theme=void, #history' },
            { type: '✨', text: 'Keyboard shortcuts — press ? for the full list (r=refresh, t=theme, m=baker, h=history…)' },
            { type: '⚡', text: 'Baker fetch optimized — uses /count + select=address (saves ~2-5MB per load)' },
            { type: '⚡', text: 'CSS minified — 230KB → 159KB (31% smaller)' },
            { type: '⚡', text: 'Theme fonts lazy-loaded — only Orbitron blocks initial render now' },
            { type: '⚡', text: 'Images optimized to WebP — OG image 277KB → 57KB, icons 117KB → 19KB' },
            { type: '🔒', text: 'Fixed GraphQL injection in .tez domain resolver — now uses parameterized variables' },
            { type: '🔒', text: 'Protocol history modal now escapes all interpolated data (XSS prevention)' },
            { type: '🔧', text: 'Whale tracker and Sleeping Giants polling now pauses when tab is backgrounded' },
            { type: '🔧', text: 'Fixed duplicate sparkline rendering on initial page load' },
            { type: '🔧', text: 'Fixed mainnet launch date: Sep 17, 2018 (was incorrectly using Jun 30 fundraiser date)' },
            { type: '✨', text: 'Mobile Overview tab now shows headline metrics (Bakers, APY, Staked, Transactions)' },
            { type: '✨', text: 'Offline indicator banner when network is unavailable' },
            { type: '🎨', text: 'Loading shimmer animation on stat cards instead of static "..."' },
            { type: '✨', text: 'Keyboard shortcuts accessible from ⚙️ Settings → ⌨️ Shortcuts (discoverable on mobile too)' },
            { type: '✨', text: 'Protocol timeline now shows year labels under key upgrade letters for at-a-glance context' },
            { type: '🔧', text: 'Clarified ETH comparison: "2 entities control 50% of stake" (was misleading)' },
            { type: '⚡', text: 'Removed cache-buster on tweets.json fetch — now properly cached by Service Worker' },
            { type: '🔧', text: 'Aligned dead price refresh config to 30min (matching actual cache TTL)' },
            { type: '🔧', text: 'Meta description no longer hardcodes stale baker counts — now generic' },
            { type: '🔧', text: 'Cycle time now fetched from RPC constants instead of hardcoded 6s' },
            { type: '⚡', text: 'Deduplicated TzKT statistics endpoint — 4 concurrent calls reduced to 1' },
            { type: '⚡', text: 'TzKT 429 rate-limit detection with exponential backoff' },
            { type: '✨', text: 'Protocol-continuity badge now links elapsed mainnet days with the amendment-history view' },
            { type: '✨', text: 'Governance countdown banner — shows active voting periods prominently' },
            { type: '✨', text: 'Network health pulse — green/yellow/red dot showing if blocks are on schedule' },
            { type: '✨', text: 'Data export — download all stats as JSON or CSV from ⚙️ → 📥 Export' },
            { type: '✨', text: 'Branded 404 page — "This block was never baked"' },
            { type: '🎨', text: 'Mobile tab labels shortened on small screens (Gov, Eco) to prevent clipping' },
        ]
    },
    {
        date: '2026-02-16',
        entries: [
            { type: '✨', text: 'Changelog — view full site history from ⚙️ settings' },
            { type: '✨', text: 'Per-card historical charts — click 📊 on any card with a sparkline' },
            { type: '🔧', text: 'My Baker: Fixed missed stats — now shows actual missed blocks/attestations for cycle and lifetime' },
            { type: '🔧', text: 'My Baker: Deferred missed rights API calls to avoid TzKT rate limiting (429s)' },
            { type: '✨', text: 'Added LB (Liquid Baking) to issuance card' },
        ]
    },
    {
        date: '2026-02-15',
        entries: [
            { type: '🔧', text: 'Fixed mobile view layout issues' },
        ]
    },
    {
        date: '2026-02-12',
        entries: [
            { type: '✨', text: 'Network Moments — dismissable highlights at the top' },
            { type: '✨', text: 'Hero section redesign' },
            { type: '✨', text: 'Search engine and agent discovery optimization' },
            { type: '✨', text: 'Hotstream & "since last visit" theme elements' },
            { type: '🎨', text: 'Bubblegum theme added' },
            { type: '🎨', text: 'Title rework and formatting improvements' },
            { type: '🎨', text: 'Better theme picker and README update' },
            { type: '✨', text: 'Feedback/contribute link added' },
            { type: '🎨', text: 'Card footers and simple design cleanup' },
            { type: '✨', text: 'New OG image for social sharing' },
            { type: '🔧', text: 'Fix historical data sharing' },
            { type: '🔧', text: 'Fix sparklines color across themes' },
            { type: '✨', text: 'New favicon' },
        ]
    },
    {
        date: '2026-02-11',
        entries: [
            { type: '✨', text: 'Price ticker moved to top' },
            { type: '✨', text: 'Staker/delegator capacity bars on My Baker' },
            { type: '✨', text: 'Pulse indicators on Giants & Whales' },
            { type: '✨', text: 'Attestation rate and DAL participation via Octez RPC' },
            { type: '✨', text: 'Bake & Stake action buttons in nav' },
            { type: '🎨', text: 'More themes: Dark, Clean, Void, Ember, Signal' },
            { type: '✨', text: 'My Baker: .tez domain resolution' },
            { type: '✨', text: 'My Baker expanded with baker estimated payments' },
            { type: '✨', text: 'Rewards calculator split out as separate feature' },
            { type: '✨', text: 'OG image for social media previews' },
            { type: '🔧', text: 'Mobile screenshot and gap fixes' },
            { type: '🎨', text: 'Mobile-specific info buttons and AI explanation on Stake-o-meter' },
        ]
    },
    {
        date: '2026-02-10',
        entries: [
            { type: '✨', text: 'My Baker lookup, Rewards Calculator, and How Tezos Compares section' },
            { type: '✨', text: 'Stake-o-meter gauge, price display, and hot streak counter' },
            { type: '✨', text: 'Social sharing with contentious protocol tweet cards' },
            { type: '✨', text: 'Sparkline bragging rights' },
            { type: '🔒', text: 'Security audit: escapeHtml, parameterized GraphQL, CSP tuning' },
            { type: '🔧', text: 'Fix APY calculation' },
            { type: '🔧', text: 'Fix favicon and mini whales display' },
            { type: '⚡', text: 'API rate limiting improvements' },
        ]
    },
    {
        date: '2026-02-09',
        entries: [
            { type: '✨', text: 'Historical data charts with full modal view' },
            { type: '✨', text: 'Sparklines on all stat cards with trend arrows' },
            { type: '✨', text: 'Protocol upgrade history timeline' },
            { type: '✨', text: 'Ultra mode with sound effects' },
            { type: '✨', text: 'Sleeping Giants tracker' },
            { type: '✨', text: '"Start Baking" banner' },
            { type: '🎨', text: 'Matrix theme set as default' },
            { type: '⚡', text: 'Data caching and "since last visit" tracking' },
            { type: '🔧', text: 'Mobile view and whale watch fixes' },
            { type: '✨', text: '7-day % change on trendlines' },
        ]
    },
    {
        date: '2026-02-08',
        entries: [
            { type: '✨', text: 'Historical data collection system' },
            { type: '🔧', text: 'Fix tz4 counting — use consensus keys, not addresses' },
            { type: '🔧', text: 'Switch to TzKT API with multiple RPC fallbacks' },
            { type: '🔧', text: 'Use tez.capital RPCs for reliability' },
        ]
    },
    {
        date: '2026-02-07',
        entries: [
            { type: '🎨', text: 'Matrix visual theme introduced' },
        ]
    },
    {
        date: '2026-01-31',
        entries: [
            { type: '✨', text: 'Updated for 6-second blocks (Tallinn protocol)' },
            { type: '✨', text: 'Arcade effects added' },
        ]
    },
    {
        date: '2026-01-14',
        entries: [
            { type: '✨', text: 'Major expansion: 5 sections, 18 stats' },
            { type: '✨', text: 'Hover tooltips for all metrics' },
            { type: '✨', text: 'Light mode toggle' },
            { type: '🎨', text: 'Premium glassmorphism redesign' },
            { type: '🔧', text: 'Fix issuance calculation and tz4 adoption targets' },
            { type: '⚡', text: '15-minute auto-refresh' },
        ]
    },
    {
        date: '2026-01-13',
        entries: [
            { type: '✨', text: 'Initial launch — Tezos Statistics Dashboard' },
        ]
    },
];

/**
 * Format date for display (e.g., "February 16, 2026")
 */
function formatDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
    });
}

/**
 * Render changelog entries into the modal
 */
function renderChangelog() {
    const body = document.getElementById('changelog-body');
    if (!body) return;

    let html = '';
    
    for (const section of CHANGELOG) {
        html += `
            <div class="changelog-section">
                <div class="changelog-date">${formatDate(section.date)}</div>
                <ul class="changelog-entries">
        `;
        
        for (const entry of section.entries) {
            html += `
                    <li class="changelog-entry">
                        <span class="changelog-type">${entry.type}</span>
                        <span class="changelog-text">${entry.text}</span>
                    </li>
            `;
        }
        
        html += `
                </ul>
            </div>
        `;
    }
    
    body.innerHTML = html;
}

/**
 * Open the changelog modal
 */
export function openChangelog() {
    const modal = document.getElementById('changelog-modal');
    if (!modal) return;
    initChangelog();
    
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
}

/**
 * Close the changelog modal
 */
function closeChangelog() {
    const modal = document.getElementById('changelog-modal');
    if (!modal) return;
    
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
}

/**
 * Initialize changelog modal and button
 */
export function initChangelog() {
    const modal = document.getElementById('changelog-modal');
    if (!modal || modal.dataset.changelogReady === '1') return;
    modal.dataset.changelogReady = '1';
    // First explicit open only; retain the same archive DOM on later visits.
    renderChangelog();
    
    // Get DOM elements
    const closeBtn = modal?.querySelector('.changelog-modal-close');
    const backdrop = modal?.querySelector('.changelog-modal-backdrop');
    
    // Close modal with close button
    if (closeBtn) {
        closeBtn.addEventListener('click', closeChangelog);
    }
    
    // Close modal with backdrop click
    if (backdrop) {
        backdrop.addEventListener('click', closeChangelog);
    }
    
    // Close modal with ESC key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal?.getAttribute('aria-hidden') === 'false') {
            closeChangelog();
        }
    });
}
