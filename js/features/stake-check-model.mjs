/**
 * Why no rewards: one plain reason for one address, free of the DOM and the
 * network so every branch can be tested in Node.
 *
 * The order of the checks is the answer. The first thing that would stop
 * rewards by itself wins, and the rest stay visible as checks underneath.
 */
import { bakerSwitchWarning, buildBakerCapacitySnapshot } from '../core/baker-capacity.mjs';

const DAY_MS = 86_400_000;
export const PAYOUT_WINDOW_DAYS = 90;

/** Exchanges as TzKT names their wallets and bakers. A label, not proof of who owns a coin. */
const EXCHANGE = /\b(binance|bitfinex|bitget|bithumb|bitstamp|bybit|coinbase|coinone|crypto\.com|gate\.io|gemini|htx|huobi|korbit|kraken|kucoin|mexc|okx|okex|upbit)\b/i;

export function exchangeName(alias) {
    return EXCHANGE.test(String(alias || '')) ? String(alias) : '';
}

export function formatTez(mutez) {
    const tez = Number(mutez) / 1e6;
    if (tez !== 0 && Math.abs(tez) < 0.01) return `${tez.toLocaleString('en-US', { maximumSignificantDigits: 2, maximumFractionDigits: 6 })} XTZ`;
    return `${tez.toLocaleString('en-US', { maximumFractionDigits: Math.abs(tez) < 1000 ? 2 : 0 })} XTZ`;
}

function day(value) {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(value);
}

/** The numbers the checks need, read from the live protocol constants. */
export function stakeProtocol(constants) {
    const number = (value) => (value === null || value === undefined || value === '' ? NaN : Number(value));
    const protocol = {
        delegationLimit: number(constants?.limit_of_delegation_over_baking),
        minBakingPower: number(constants?.minimal_stake),
        minOwnStake: number(constants?.minimal_frozen_stake),
        rightsDelay: number(constants?.consensus_rights_delay),
        // The cycle of the request, then the full cycles the protocol waits.
        unstakeCycles: number(constants?.unstake_finalization_delay) + 1,
        cycleMs: number(constants?.blocks_per_cycle) * number(constants?.minimal_block_delay) * 1000
    };
    return Object.values(protocol).every((value) => Number.isFinite(value) && value > 0) ? protocol : null;
}

function lastPayer(senders) {
    return senders.filter((sender) => sender.likely && Number.isFinite(sender.lastTime))
        .sort((left, right) => right.lastTime - left.lastTime)[0] || null;
}

/** A payer still counts as paying until it is clearly overdue by its own rhythm. */
function stillPaying(payer, now) {
    return Boolean(payer) && now - payer.lastTime <= Math.max(10, 3 * (payer.everyDays || 0)) * DAY_MS;
}

const clock = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function dayTime(value) {
    return `${clock.format(new Date(value))} UTC`;
}

/**
 * One unstake request as four steps. Unlocking happens by itself; finalizing
 * is a separate operation, and until it lands the XTZ cannot be spent.
 */
export function unstakeTimeline(row, cycle) {
    const unlockCycle = Number(row.unlockCycle);
    const finalized = row.status === 'finalized';
    const unlocked = finalized || cycle >= unlockCycle;
    const restaked = Number(row.restakedAmount) || 0;
    const slashed = Number(row.slashedAmount) || 0;
    const amount = Number(row.actualAmount) || 0;
    return {
        id: row.id,
        amount: finalized || amount ? amount : Number(row.requestedAmount) || 0,
        baker: row.baker?.alias || row.baker?.address || '',
        state: finalized ? (amount ? 'finalized' : 'restaked') : unlocked ? 'ready' : 'frozen',
        unlockTime: row.unlockTime,
        notes: [
            restaked ? `${formatTez(restaked)} of the request was staked again.` : '',
            slashed ? `${formatTez(slashed)} was lost to a slashing penalty on the baker.` : ''
        ].filter(Boolean),
        steps: [
            { label: 'Requested', state: 'done', detail: `${dayTime(row.firstTime)}, in cycle ${row.cycle}` },
            { label: `Frozen until cycle ${unlockCycle}`, state: unlocked ? 'done' : 'now', detail: unlocked ? `Unlocked ${dayTime(row.unlockTime)}` : 'It earns no staking rewards, and can still be slashed for what the baker did before.' },
            { label: 'Ready to finalize', state: finalized ? 'done' : unlocked ? 'now' : 'next', detail: finalized ? 'No longer waiting' : unlocked ? 'Unlocked, but not spendable yet.' : `Around ${dayTime(row.unlockTime)}` },
            { label: 'Finalized', state: finalized ? 'done' : 'next', detail: finalized ? `${dayTime(row.lastTime)}. Back in the spendable balance.` : 'Its own step: choose Finalize in your wallet. Staking or unstaking again also does it, and some bakers and bots do it for you.' }
        ]
    };
}

/** What changing baker would do to this wallet, if it was done now. */
export function bakerSwitchImpact({ account, unstakes, protocol, cycle, cycleEnd }) {
    const staked = Number(account.stakedBalance) || 0;
    const waitDays = Math.round(protocol.unstakeCycles * protocol.cycleMs / DAY_MS);
    const waiting = unstakes.filter((row) => row.status !== 'finalized' && cycle < Number(row.unlockCycle));
    const elsewhere = waiting.filter((row) => row.baker?.address && row.baker.address !== account.delegate?.address);
    if (staked) {
        return {
            tone: 'watch',
            title: `Changing baker unstakes all ${formatTez(staked)}`,
            detail: `${bakerSwitchWarning(waitDays)} Done now, it would unlock around ${dayTime(cycleEnd + (protocol.unstakeCycles - 1) * protocol.cycleMs)}.`
        };
    }
    if (elsewhere.length) {
        const last = Math.max(...elsewhere.map((row) => Date.parse(row.unlockTime)));
        return {
            tone: 'watch',
            title: `You cannot stake with ${account.delegate?.alias || 'a new baker'} yet`,
            detail: `Stake that is leaving ${elsewhere[0].baker.alias || 'your earlier baker'} has to unlock first, around ${dayTime(last)}. Delegating to the new baker already works for the XTZ you can spend.`
        };
    }
    return null;
}

/**
 * account and baker are TzKT account rows, staking and delegating are finished
 * and running cycle rows, senders come from the tax tool's payout detection
 * with the time of each sender's last payment added.
 */
export function rewardsVerdict({ account, baker, staking = [], delegating = [], senders = [], unstakes = [], cycle, protocol, now = Date.now() }) {
    const total = Number(account.balance) || 0;
    const staked = Number(account.stakedBalance) || 0;
    const unstaked = Number(account.unstakedBalance) || 0;
    const liquid = Math.max(0, total - staked - unstaked);
    const name = baker?.alias || (baker ? 'This baker' : '');
    const finished = (rows) => rows.filter((row) => Number(row.cycle) < cycle).slice(0, 30);
    const stakingPaid = finished(staking).reduce((sum, row) => sum + row.mutez, 0);
    const share = finished(delegating).reduce((sum, row) => sum + row.mutez, 0);
    const payer = lastPayer(senders);
    const paying = stillPaying(payer, now);
    const capacity = baker ? buildBakerCapacitySnapshot(baker, protocol.delegationLimit) : null;
    const over = capacity ? capacity.externalDelegated - capacity.maxDelegation : 0;
    const cannotBake = baker && (Number(baker.bakingPower) < protocol.minBakingPower || Number(baker.stakedBalance) < protocol.minOwnStake);
    const edge = capacity?.rewardEdge ?? 0;
    const delegatedAt = Date.parse(account.delegationTime);
    // Rights are drawn from a finished cycle for one that starts rightsDelay later.
    const firstPaidAt = delegatedAt + (protocol.rightsDelay + 2) * protocol.cycleMs;
    const ready = unstakes.filter((row) => row.ready);
    const unlockAt = Math.max(...unstakes.map((row) => Date.parse(row.unlockTime)));

    const checks = [];
    const check = (label, value, tone) => checks.push({ label, value, tone });
    const answer = (id, tone, title, detail, next = null) => ({ id, tone, title, detail, next, checks });

    if (account.type === 'empty' || (!total && !baker && account.type !== 'delegate')) {
        return answer('empty', 'watch', 'There is no XTZ at this address',
            'An address with no balance earns nothing. Check that you pasted the right one.');
    }
    if (exchangeName(account.alias) && account.type !== 'delegate') {
        return answer('exchange-wallet', 'watch', `This address belongs to an exchange: ${account.alias}`,
            'Coins kept on an exchange sit in its own shared wallets, so rewards go to the exchange. Look for them in your exchange account, or move the coins to your own wallet and delegate from there.');
    }
    if (account.type === 'delegate') {
        return account.active === false
            ? answer('own-baker-inactive', 'risk', 'This address is a baker, and it is inactive',
                'An inactive baker is given no blocks to bake or attest, so neither it nor its delegators earn. Reactivate it to start again.')
            : answer('own-baker', 'good', 'This address is a baker',
                'It earns protocol rewards directly, added to its own balance and stake with no transfer to look for. My Tezos shows them cycle by cycle.', { label: 'Open My Tezos', href: '/my/' });
    }

    check('Baker', baker ? name : 'None', baker ? 'good' : 'risk');
    if (baker) {
        check('Baker is active', baker.active === false ? 'No' : cannotBake ? 'Too small to bake' : 'Yes', baker.active === false || cannotBake ? 'risk' : 'good');
        check('Room for delegations', over > 0 ? `${formatTez(over * 1e6)} over` : 'Yes', over > 0 ? 'watch' : 'good');
    }
    check('Staked', staked ? formatTez(staked) : 'Nothing', '');
    if (unstaked) check('Being unstaked', formatTez(unstaked), 'watch');
    if (baker) {
        check(`Payments that look like payouts · ${PAYOUT_WINDOW_DAYS} days`, payer ? `Last on ${day(payer.lastTime)}` : 'None', paying ? 'good' : '');
    }

    const unstakeNote = ready.length
        ? 'It is unlocked now. Finalize it in your wallet to be able to spend it.'
        : Number.isFinite(unlockAt) ? `It unlocks around ${day(unlockAt)}, and then has to be finalized.` : 'It has to unlock and then be finalized.';
    if (!baker) {
        if (unstaked) {
            return answer('unstaking', 'watch', 'You are unstaking, and have no baker',
                `${formatTez(unstaked)} is on its way out of staking and earns no staking rewards. ${unstakeNote} Choose a baker to start earning again.`, { label: 'Compare bakers', href: '/leaderboard/' });
        }
        return answer('not-delegated', 'risk', 'This wallet is not delegated',
            'Only XTZ that is delegated to a baker or staked with one earns rewards. Delegating keeps your coins spendable and in your wallet.', { label: 'Compare bakers', href: '/leaderboard/' });
    }
    const compare = { label: 'Compare bakers', href: '/leaderboard/' };
    if (baker.active === false) {
        return answer('baker-inactive', 'risk', `${name} is no longer active`,
            `An inactive baker is given no blocks to bake or attest, so there is nothing to share with you. ${staked || unstaked ? 'Changing baker also unstakes everything you have staked.' : 'You can change baker at any time, and your coins stay spendable.'}`, compare);
    }
    if (cannotBake) {
        return answer('baker-too-small', 'risk', `${name} is too small to bake`,
            `A baker needs ${formatTez(protocol.minOwnStake)} of its own stake and ${formatTez(protocol.minBakingPower)} of baking power. Below that it is given no blocks, so it earns nothing to share.`, compare);
    }
    if (staked) {
        const rest = liquid > staked ? ` The ${formatTez(liquid)} you have not staked is only delegated, and ${name} pays for that part separately, if it pays at all.` : '';
        if (edge >= 1) {
            return answer('staked-edge', 'risk', `${name} keeps all staking rewards`,
                `This baker’s edge is 100%, so stakers receive none of what their stake earns.${rest}`, compare);
        }
        if (stakingPaid > 0) {
            return answer('staked', 'good', 'Your rewards are arriving, inside your stake',
                `Staking rewards are added to your staked balance every cycle, so no transfer ever shows up. You earned ${formatTez(stakingPaid)} in the last ${finished(staking).length} finished cycles.${rest}`, { label: 'See them in My Tezos', href: '/my/' });
        }
        return answer('staked-new', 'watch', 'Your stake has not earned its first reward yet',
            `New stake starts to count about ${protocol.rightsDelay + 1} cycles after you stake. From then on rewards are added to your staked balance, with no transfer.${rest}`);
    }
    if (unstaked > liquid) {
        return answer('unstaking', 'watch', 'Your XTZ is being unstaked',
            `${formatTez(unstaked)} is on its way out of staking and earns no staking rewards. ${unstakeNote}`, { label: 'See each step', href: '/stake/?view=unstake' });
    }
    if (paying) {
        return answer('paying', 'good', 'Payouts do seem to be arriving',
            `${payer.alias || 'One sender'} last paid this wallet on ${day(payer.lastTime)}, usually ${formatTez(payer.typicalMutez)}. It looks like a payout wallet by its name or its steady rhythm. Bakers often pay from a different address than the one you delegate to.`,
            { label: 'See the sender', href: `https://tzkt.io/${payer.address}` });
    }
    if (now < firstPaidAt) {
        return answer('too-early', 'watch', 'It is too early for a first payout',
            `You delegated on ${day(delegatedAt)}. The first cycle that can count you ends around ${day(firstPaidAt)}, and bakers pay some time after that.`);
    }
    const stopped = payer ? ` The last payment that looked like a payout came on ${day(payer.lastTime)}.` : '';
    if (exchangeName(baker.alias)) {
        return answer('exchange-baker', 'watch', `You delegate to an exchange: ${baker.alias}`,
            `Exchanges normally credit rewards inside their customers’ accounts, not to outside wallets. If this is your own wallet, ask them whether they pay it at all.${stopped}`, compare);
    }
    if (over > 0) {
        return answer('baker-full', 'watch', `${name} has more delegations than it can use`,
            `It holds ${formatTez(capacity.externalDelegated * 1e6)} in delegations and can use ${formatTez(capacity.maxDelegation * 1e6)}. The extra earns nothing, so every delegator’s part shrinks and some may get none.${stopped}`, compare);
    }
    const estimate = share > 0
        ? `Your part of its rewards was about ${formatTez(share)} over the last ${finished(delegating).length} finished cycles, before its fee.`
        : '';
    return answer('ask-baker', 'watch', `Nothing on chain explains it. Ask ${baker.alias || 'your baker'}`,
        ['You are delegated to an active baker that has room. Paying delegators is up to each baker: when, how much, and from what minimum.',
            estimate, stopped.trim() || `No payment to this wallet in the last ${PAYOUT_WINDOW_DAYS} days looks like a payout.`].filter(Boolean).join(' '),
        { label: 'Open this baker', href: `https://tzkt.io/${baker.address}` });
}
