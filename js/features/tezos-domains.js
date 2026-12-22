import { renderChamberVerdict } from '../ui/chamber-reading.js';
import { requestChamberClose, getChamberScrollContainer } from '../ui/chamber-accessibility.js';
/**
 * Tezos Domains Chamber
 * Live identity, auction, market, and expiration pulse for .tez names.
 */

import { debounce, escapeHtml, formatFreshnessStamp, formatLiveDuration, startLiveTimeTicker } from '../core/utils.js';
import { versionedAsset } from '../core/asset-version.js';
import { startChamberPolling } from '../core/chamber-polling.js';
import { quietlySyncHtml, quietlySyncElement } from '../core/quiet-refresh.js';
import { activateChamberDialog, deactivateChamberDialog, wireChamberLauncher } from '../ui/chamber-accessibility.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';

const TEZOS_DOMAINS_ENDPOINT = 'https://api.tezos.domains/graphql';
const TEZOS_DOMAINS_CSS_URL = versionedAsset('/css/tezos-domains.min.css');
const CHAMBER_REFRESH_MS = 2 * 60 * 1000;
const ENTRY_REFRESH_MS = 15 * 60 * 1000;
const MIN_HIGH_VALUE_MUTEZ = '25000000';
const ASPIRATIONAL_ASK_MUTEZ = 100000 * 1e6;
const STALE_MS = 45 * 60 * 1000;
const TEZ_DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+tez$/i;
const BLOCKED_NAME_PARTS = Object.freeze([
    'porn',
    'xxx',
    'nude',
    'fuck',
    'shit',
    'cunt',
    'nigg',
    'rape',
    'slut',
    'whore',
    'hitler',
    'nazi',
    'scam',
    'phish',
    'drain',
    'rugpull'
]);

let entryTimer = null;
let stopDomainsPolling;
let chamberRequest = 0;
let activeDataFetch = null;
let lookupState = { status: 'idle', name: '' };
let lookupToken = 0;
let savedBodyOverflow = null;
let savedHtmlOverflow = null;

function ensureTezosDomainsStyles() {
    return ensureChamberStylesheet('tezos-domains-css', TEZOS_DOMAINS_CSS_URL);
}

function isLikelySafeName(name) {
    const normalized = String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
    return Boolean(normalized) && !BLOCKED_NAME_PARTS.some((part) => normalized.includes(part));
}

function domainUrl(name) {
    return `https://app.tezos.domains/domain/${encodeURIComponent(name)}`;
}

function ledgerFlowUrl(name) {
    return `#ledger-flow=${encodeURIComponent(name)}`;
}

function tzktOperationUrl(hash) {
    return `https://tzkt.io/${encodeURIComponent(hash)}`;
}

function shortHash(value) {
    const text = String(value || '');
    if (text.length <= 13) return text || 'operation';
    return `${text.slice(0, 7)}...${text.slice(-5)}`;
}

function formatCount(value) {
    return Number(value || 0).toLocaleString('en-US');
}

function formatTez(mutez, options = {}) {
    const value = Number(mutez || 0) / 1e6;
    if (!Number.isFinite(value)) return '0 XTZ';
    const suffix = options.unit === false ? '' : ' XTZ';
    if (Math.abs(value) >= 1000000000) return `${(value / 1000000000).toFixed(2)}B${suffix}`;
    if (Math.abs(value) >= 1000000) return `${(value / 1000000).toFixed(2)}M${suffix}`;
    if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}K${suffix}`;
    if (Math.abs(value) >= 100) return `${value.toFixed(0)}${suffix}`;
    if (Math.abs(value) >= 10) return `${value.toFixed(1)}${suffix}`;
    if (Math.abs(value) >= 1) return `${value.toFixed(2)}${suffix}`;
    if (value > 0) return `<0.01${suffix}`;
    return `0${suffix}`;
}

function formatAge(value) {
    if (!value) return 'time unknown';
    const diff = Date.now() - new Date(value).getTime();
    if (!Number.isFinite(diff) || diff < 0) return 'just now';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 365) return `${days}d ago`;
    return `${Math.floor(days / 365)}y ago`;
}

function formatDate(value) {
    if (!value) return 'open ended';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return 'unknown';
    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: date.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric',
        timeZone: 'UTC'
    });
}

function normalizeDomainInput(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (!raw) return { name: '', error: '' };
    const cleaned = raw.replace(/^@+/, '').replace(/\s+/g, '');
    const name = cleaned.endsWith('.tez') ? cleaned : `${cleaned}.tez`;
    if (name.length > 253 || !TEZ_DOMAIN_RE.test(name)) {
        return { name, error: 'Use a valid .tez name, such as builder.tez.' };
    }
    if (!isLikelySafeName(name)) {
        return { name, error: 'Try a different .tez name.' };
    }
    return { name, error: '' };
}

function formatTimeDistance(value) {
    if (!value) return 'unknown';
    const diff = new Date(value).getTime() - Date.now();
    if (!Number.isFinite(diff)) return 'unknown';
    if (diff <= 0) return 'now';
    const minutes = Math.ceil(diff / 60000);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.ceil(minutes / 60);
    if (hours < 48) return `${hours}h`;
    const days = Math.ceil(hours / 24);
    return `${days}d`;
}

function formatElapsedDuration(value) {
    const time = new Date(value).getTime();
    if (!Number.isFinite(time)) return 'unknown';
    return formatLiveDuration(Date.now() - time, { includeSeconds: false });
}

function liveAgeAttr(value, options = {}) {
    if (!value) return '';
    const attrs = [
        `data-live-age="${escapeHtml(value)}"`,
        options.prefix ? `data-live-prefix="${escapeHtml(options.prefix)}"` : '',
        options.suffix ? `data-live-suffix="${escapeHtml(options.suffix)}"` : ''
    ].filter(Boolean).join(' ');
    return ` ${attrs}`;
}

function liveCountdownAttr(value, options = {}) {
    if (!value) return '';
    const attrs = [
        `data-live-countdown="${escapeHtml(value)}"`,
        options.prefix ? `data-live-prefix="${escapeHtml(options.prefix)}"` : '',
        options.suffix ? `data-live-suffix="${escapeHtml(options.suffix)}"` : '',
        options.ended ? `data-live-ended="${escapeHtml(options.ended)}"` : '',
        options.seconds === false ? 'data-live-seconds="false"' : ''
    ].filter(Boolean).join(' ');
    return ` ${attrs}`;
}

function liveDurationSinceAttr(value, options = {}) {
    if (!value) return '';
    const attrs = [
        `data-live-duration-since="${escapeHtml(value)}"`,
        options.prefix ? `data-live-prefix="${escapeHtml(options.prefix)}"` : '',
        options.suffix ? `data-live-suffix="${escapeHtml(options.suffix)}"` : '',
        options.seconds === false ? 'data-live-seconds="false"' : ''
    ].filter(Boolean).join(' ');
    return ` ${attrs}`;
}

function reverseName(record) {
    return record?.domain?.name || '';
}

function actorLabel(address, record) {
    return reverseName(record) || shortHash(address);
}

function domainNameFromEvent(event) {
    return event?.domainName || reverseName(event?.sourceAddressReverseRecord) || event?.domain?.name || '';
}

function eventTone(event) {
    const type = event?.type || event?.__typename || '';
    if (type.includes('OFFER') || type.includes('AUCTION')) return 'market';
    if (type.includes('TRANSFER') || type.includes('REVERSE')) return 'identity';
    if (type.includes('RENEW')) return 'renewal';
    return 'register';
}

function eventLabel(event) {
    switch (event?.type) {
        case 'DOMAIN_BUY_EVENT':
            return `registered ${formatTez(event.price)}`;
        case 'AUCTION_SETTLE_EVENT':
            return `auction settled ${formatTez(event.winningBid)}`;
        case 'DOMAIN_RENEW_EVENT':
            return `renewed ${event.durationInDays ? `${Math.round(event.durationInDays / 365)}y` : ''}`.trim();
        case 'DOMAIN_TRANSFER_EVENT':
            return `transferred to ${actorLabel(event.newOwner, event.newOwnerReverseRecord)}`;
        case 'DOMAIN_SET_CHILD_RECORD_EVENT':
            return event.isNewRecord ? 'new subdomain' : 'subdomain updated';
        case 'OFFER_PLACED_EVENT':
            return `listed ${formatTez(event.price)}`;
        case 'OFFER_EXECUTED_EVENT':
            return `sold ${formatTez(event.price)}`;
        case 'BUY_OFFER_PLACED_EVENT':
            return `bid wanted ${formatTez(event.price)}`;
        case 'BUY_OFFER_EXECUTED_EVENT':
            return `buy offer hit ${formatTez(event.price)}`;
        case 'AUCTION_BID_EVENT':
            return `auction bid ${formatTez(event.bidAmount)}`;
        case 'REVERSE_RECORD_CLAIM_EVENT':
            return 'claimed reverse record';
        case 'REVERSE_RECORD_UPDATE_EVENT':
            return 'updated reverse record';
        default:
            return String(event?.type || 'domain event').replaceAll('_', ' ').toLowerCase();
    }
}

function eventTypeChip(event) {
    switch (event?.type) {
        case 'DOMAIN_BUY_EVENT':
            return 'register';
        case 'AUCTION_SETTLE_EVENT':
        case 'AUCTION_BID_EVENT':
            return 'auction';
        case 'DOMAIN_RENEW_EVENT':
            return 'renew';
        case 'DOMAIN_TRANSFER_EVENT':
            return 'transfer';
        case 'DOMAIN_SET_CHILD_RECORD_EVENT':
            return 'subdomain';
        case 'OFFER_PLACED_EVENT':
        case 'OFFER_EXECUTED_EVENT':
            return 'ask';
        case 'BUY_OFFER_PLACED_EVENT':
        case 'BUY_OFFER_EXECUTED_EVENT':
            return 'bid';
        case 'REVERSE_RECORD_CLAIM_EVENT':
        case 'REVERSE_RECORD_UPDATE_EVENT':
            return 'reverse';
        default:
            return 'event';
    }
}

function eventValue(event) {
    return event?.price || event?.winningBid || event?.bidAmount || event?.transactionAmount || '';
}

function eventValueNumber(event) {
    const value = Number(eventValue(event));
    return Number.isFinite(value) ? value : 0;
}

function eventKey(event) {
    return String(event?.id || event?.operationGroupHash || [
        event?.type || event?.__typename || 'event',
        domainNameFromEvent(event),
        event?.block?.timestamp || '',
        eventValue(event) || ''
    ].join(':'));
}

function dispatchHotSignal(detail) {
    if (typeof window === 'undefined' || typeof window.CustomEvent !== 'function') return;
    window.dispatchEvent(new CustomEvent('hot-signal', { detail }));
}

function safeHotId(value, fallback = 'signal') {
    return String(value || fallback).replace(/[^a-z0-9-]/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase() || fallback;
}

function dispatchTezosDomainsHotSignals(data) {
    if (!data) return;
    const registrations24h = Number(data.counts?.registrations24h || 0);
    if (registrations24h >= 10) {
        dispatchHotSignal({
            id: 'domains-registrations-24h',
            category: 'domains',
            kind: 'state',
            visual: 'domains',
            spectacle: 'curious',
            score: 82,
            title: '.tez registrations',
            detail: 'Identity pulse',
            text: `${formatCount(registrations24h)} .tez names registered in the last 24h.`,
            route: '/domains/',
            ttlMs: ENTRY_REFRESH_MS * 2
        });
    }

    const liveAuction = data.liveAuctions?.[0];
    const auctionName = liveAuction?.domainName || liveAuction?.domain?.name || '';
    const auctionBid = Number(liveAuction?.highestBid?.amount || liveAuction?.bidAmountSum || 0);
    const auctionEndsAt = liveAuction?.endsAtUtc || '';
    const auctionEnds = auctionEndsAt ? new Date(auctionEndsAt).getTime() : 0;
    const auctionTtl = auctionEnds - Date.now();
    if (auctionName && auctionBid >= Number(MIN_HIGH_VALUE_MUTEZ) && auctionTtl > 0) {
        dispatchHotSignal({
            id: `domains-live-auction-${safeHotId(auctionName)}`,
            category: 'domains',
            kind: 'event',
            visual: 'domains',
            spectacle: 'headliner',
            score: 100,
            title: 'Live .tez auction',
            detail: `ends in ${formatTimeDistance(auctionEndsAt)}`,
            text: `${auctionName} auction is at ${formatTez(auctionBid)}.`,
            route: '/domains/',
            createdAt: new Date(liveAuction?.highestBid?.timestamp || Date.now()).getTime(),
            expiresAt: auctionEnds
        });
    }

    const settlement = data.recentEvents?.find((event) => event?.type === 'AUCTION_SETTLE_EVENT' && eventValueNumber(event) > 0);
    if (settlement) {
        const settledAt = new Date(settlement.block?.timestamp || Date.now()).getTime();
        const age = Date.now() - settledAt;
        if (Number.isFinite(age) && age >= 0 && age < 24 * 60 * 60 * 1000) {
            const name = domainNameFromEvent(settlement) || '.tez name';
            dispatchHotSignal({
                id: `domains-auction-settled-${safeHotId(eventKey(settlement))}`,
                category: 'domains',
                kind: 'event',
                visual: 'domains',
                spectacle: 'headliner',
                score: 106,
                title: 'Auction settled',
                detail: formatTez(eventValueNumber(settlement)),
                text: `${name} sold at auction for ${formatTez(eventValueNumber(settlement))}.`,
                route: '/domains/',
                createdAt: settledAt,
                ttlMs: 24 * 60 * 60 * 1000
            });
        }
    }

    const expiringSoon = Number(data.counts?.expiringSoon || data.expiringSoon?.length || 0);
    if (expiringSoon >= 5) {
        dispatchHotSignal({
            id: 'domains-expiring-soon',
            category: 'domains',
            kind: 'state',
            visual: 'domains',
            spectacle: 'curious',
            score: 70,
            title: '.tez expiry pressure',
            detail: 'Renewal window',
            text: `${formatCount(expiringSoon)} .tez names expire in the next renewal window.`,
            route: '/domains/',
            ttlMs: ENTRY_REFRESH_MS * 2
        });
    }
}

function gqlQuery(now = new Date()) {
    const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const next30d = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    return {
        variables: {
            d24: since24h,
            d7: since7d,
            d30: since30d,
            soon: next30d,
            now: now.toISOString(),
            minHighValue: MIN_HIGH_VALUE_MUTEZ
        },
        query: `query TezosDomainsChamber($d24: DateTime!, $d7: DateTime!, $d30: DateTime!, $now: DateTime!, $soon: DateTime!, $minHighValue: Mutez!) {
            block { level timestamp }
            registrations24h: events(first: 1, where: { block: { timestamp: { greaterThanOrEqualTo: $d24 } }, type: { in: [DOMAIN_BUY_EVENT, AUCTION_SETTLE_EVENT] } }) { totalCount }
            renewals24h: events(first: 1, where: { block: { timestamp: { greaterThanOrEqualTo: $d24 } }, type: { in: [DOMAIN_RENEW_EVENT] } }) { totalCount }
            transfers24h: events(first: 1, where: { block: { timestamp: { greaterThanOrEqualTo: $d24 } }, type: { in: [DOMAIN_TRANSFER_EVENT] } }) { totalCount }
            subdomains24h: events(first: 1, where: { block: { timestamp: { greaterThanOrEqualTo: $d24 } }, type: { in: [DOMAIN_SET_CHILD_RECORD_EVENT] } }) { totalCount }
            reverseRecords24h: events(first: 1, where: { block: { timestamp: { greaterThanOrEqualTo: $d24 } }, type: { in: [REVERSE_RECORD_CLAIM_EVENT, REVERSE_RECORD_UPDATE_EVENT] } }) { totalCount }
            marketplace7d: events(first: 1, where: { block: { timestamp: { greaterThanOrEqualTo: $d7 } }, type: { in: [OFFER_PLACED_EVENT, OFFER_EXECUTED_EVENT, BUY_OFFER_PLACED_EVENT, BUY_OFFER_EXECUTED_EVENT, AUCTION_BID_EVENT, AUCTION_SETTLE_EVENT] } }) { totalCount }
            registrations7d: events(first: 1, where: { block: { timestamp: { greaterThanOrEqualTo: $d7 } }, type: { in: [DOMAIN_BUY_EVENT, AUCTION_SETTLE_EVENT] } }) { totalCount }
            highValueRecent: events(first: 14, order: { field: TIMESTAMP, direction: DESC }, where: { block: { timestamp: { greaterThanOrEqualTo: $d30 } }, price: { greaterThanOrEqualTo: $minHighValue }, type: { in: [DOMAIN_BUY_EVENT, DOMAIN_RENEW_EVENT, OFFER_PLACED_EVENT, OFFER_EXECUTED_EVENT, BUY_OFFER_PLACED_EVENT, BUY_OFFER_EXECUTED_EVENT] } }) {
                totalCount
                items {
                    __typename
                    id
                    type
                    sourceAddress
                    sourceAddressReverseRecord { domain { name } }
                    block { level timestamp }
                    ... on DomainBuyEvent { domainName price durationInDays operationGroupHash }
                    ... on DomainRenewEvent { domainName price durationInDays operationGroupHash }
                    ... on OfferPlacedEvent { domainName price priceWithoutFee expiresAtUtc tokenId operationGroupHash }
                    ... on OfferExecutedEvent { domainName price priceWithoutFee sellerAddress sellerAddressReverseRecord { domain { name } } tokenId operationGroupHash }
                    ... on BuyOfferPlacedEvent { domainName price priceWithoutFee expiresAtUtc domainOwner tokenId operationGroupHash }
                    ... on BuyOfferExecutedEvent { domainName price priceWithoutFee buyerAddress buyerAddressReverseRecord { domain { name } } tokenId operationGroupHash }
                }
            }
            liveAuctions: auctions(first: 8, where: { state: { in: [IN_PROGRESS] } }, order: { field: HIGHEST_BID_AMOUNT, direction: DESC }) {
                totalCount
                items { domainName state bidCount countOfUniqueBidders bidAmountSum endsAtUtc highestBid { amount bidder bidderReverseRecord { domain { name } } timestamp } operationGroupHash }
            }
            settlementAuctions: auctions(first: 6, where: { state: { in: [CAN_BE_SETTLED] } }, order: { field: ENDS_AT, direction: DESC }) {
                totalCount
                items { domainName state bidCount countOfUniqueBidders bidAmountSum endsAtUtc highestBid { amount bidder bidderReverseRecord { domain { name } } timestamp } operationGroupHash }
            }
            sellOffers: offers(first: 8, where: { state: { in: [ACTIVE] } }, order: { field: PRICE, direction: DESC }) {
                totalCount
                items { domain { name owner } state price priceWithoutFee createdAtUtc expiresAtUtc sellerAddress sellerAddressReverseRecord { domain { name } } operationGroupHash }
            }
            buyOffers: buyOffers(first: 6, where: { state: { in: [ACTIVE] } }, order: { field: PRICE, direction: DESC }) {
                totalCount
                items { domain { name owner } state price priceWithoutFee createdAtUtc expiresAtUtc buyerAddress buyerAddressReverseRecord { domain { name } } operationGroupHash }
            }
            expiringSoon: domains(first: 10, where: { level: { equalTo: 2 }, validity: VALID, expiresAtUtc: { greaterThan: $now, lessThanOrEqualTo: $soon } }, order: { field: EXPIRES_AT, direction: ASC }) {
                totalCount
                items { name expiresAtUtc owner ownerReverseRecord { domain { name } } address tokenId }
            }
        }`
    };
}

function gqlRecentEventsQuery() {
    return {
        query: `query TezosDomainsRecentEvents {
            recentEvents: events(first: 22, order: { field: TIMESTAMP, direction: DESC }, where: { type: { notIn: [DOMAIN_COMMIT_EVENT] } }) {
                totalCount
                items {
                    __typename
                    id
                    type
                    sourceAddress
                    sourceAddressReverseRecord { domain { name } }
                    block { level timestamp }
                    ... on DomainBuyEvent { domainName price durationInDays domainOwnerAddress operationGroupHash }
                    ... on DomainRenewEvent { domainName price durationInDays operationGroupHash }
                    ... on DomainSetChildRecordEvent { domainName isNewRecord domainOwnerAddress operationGroupHash }
                    ... on DomainTransferEvent { domainName newOwner newOwnerReverseRecord { domain { name } } operationGroupHash }
                    ... on OfferPlacedEvent { domainName price priceWithoutFee expiresAtUtc tokenId operationGroupHash }
                    ... on OfferExecutedEvent { domainName price priceWithoutFee sellerAddress sellerAddressReverseRecord { domain { name } } tokenId operationGroupHash }
                    ... on BuyOfferPlacedEvent { domainName price priceWithoutFee expiresAtUtc domainOwner tokenId operationGroupHash }
                    ... on BuyOfferExecutedEvent { domainName price priceWithoutFee buyerAddress buyerAddressReverseRecord { domain { name } } tokenId operationGroupHash }
                    ... on AuctionBidEvent { domainName bidAmount previousBidAmount previousBidderAddress transactionAmount operationGroupHash }
                    ... on AuctionSettleEvent { domainName winningBid registrationDurationInDays operationGroupHash }
                }
            }
        }`
    };
}

function gqlNameLookupQuery(name) {
    return {
        variables: { name },
        query: `query TezosDomainsNameLookup($name: String!) {
            block { level timestamp }
            domain(name: $name) {
                name
                address
                owner
                expiresAtUtc
                level
                tokenId
                ownerReverseRecord { domain { name } }
                addressReverseRecord { domain { name } }
            }
            currentAuction(domainName: $name) {
                domainName
                state
                bidCount
                countOfUniqueBidders
                bidAmountSum
                endsAtUtc
                highestBid { amount bidder bidderReverseRecord { domain { name } } timestamp }
                operationGroupHash
            }
            currentOffer(domainName: $name) {
                domain { name owner }
                state
                price
                priceWithoutFee
                createdAtUtc
                expiresAtUtc
                sellerAddress
                sellerAddressReverseRecord { domain { name } }
                operationGroupHash
            }
            buyOffers(first: 3, where: { domainName: { equalTo: $name }, state: { in: [ACTIVE] } }, order: { field: PRICE, direction: DESC }) {
                totalCount
                items {
                    domain { name owner }
                    state
                    price
                    priceWithoutFee
                    expiresAtUtc
                    buyerAddress
                    buyerAddressReverseRecord { domain { name } }
                    operationGroupHash
                }
            }
            recentEvents: events(first: 4, order: { field: TIMESTAMP, direction: DESC }, where: { domainName: { equalTo: $name }, type: { notIn: [DOMAIN_COMMIT_EVENT] } }) {
                totalCount
                items {
                    __typename
                    id
                    type
                    sourceAddress
                    sourceAddressReverseRecord { domain { name } }
                    block { level timestamp }
                    ... on DomainBuyEvent { domainName price durationInDays domainOwnerAddress operationGroupHash }
                    ... on DomainRenewEvent { domainName price durationInDays operationGroupHash }
                    ... on DomainSetChildRecordEvent { domainName isNewRecord domainOwnerAddress operationGroupHash }
                    ... on DomainTransferEvent { domainName newOwner newOwnerReverseRecord { domain { name } } operationGroupHash }
                    ... on OfferPlacedEvent { domainName price priceWithoutFee expiresAtUtc tokenId operationGroupHash }
                    ... on OfferExecutedEvent { domainName price priceWithoutFee sellerAddress sellerAddressReverseRecord { domain { name } } tokenId operationGroupHash }
                    ... on BuyOfferPlacedEvent { domainName price priceWithoutFee expiresAtUtc domainOwner tokenId operationGroupHash }
                    ... on BuyOfferExecutedEvent { domainName price priceWithoutFee buyerAddress buyerAddressReverseRecord { domain { name } } tokenId operationGroupHash }
                    ... on AuctionBidEvent { domainName bidAmount previousBidAmount previousBidderAddress transactionAmount operationGroupHash }
                    ... on AuctionSettleEvent { domainName winningBid registrationDurationInDays operationGroupHash }
                }
            }
        }`
    };
}

async function fetchTezosDomainsGraphql(body) {
    const response = await fetch(TEZOS_DOMAINS_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000)
    });
    if (!response.ok) throw new Error(`Tezos Domains GraphQL ${response.status}`);
    const payload = await response.json();
    if (payload.errors?.length) throw new Error(payload.errors.map((error) => error.message).join('; '));
    return payload.data || {};
}

function fetchTezosDomainsData() {
    if (!activeDataFetch) {
        activeDataFetch = Promise.all([
            fetchTezosDomainsGraphql(gqlQuery()),
            fetchTezosDomainsGraphql(gqlRecentEventsQuery())
        ]).then(([data, { recentEvents }]) => {
            // A failed feed is not an empty market. Publish both reads together.
            if (!data.block?.level || !Array.isArray(recentEvents?.items) || !data.liveAuctions?.items) {
                throw new Error('Tezos Domains snapshot incomplete');
            }
            return normalizeData({ ...data, recentEvents });
        }).finally(() => { activeDataFetch = null; });
    }
    return activeDataFetch;
}

function safeItems(connection, limit = Infinity) {
    return (connection?.items || [])
        .filter((item) => isLikelySafeName(item.domainName || item.domain?.name || item.name || reverseName(item.sourceAddressReverseRecord)))
        .slice(0, limit);
}

function normalizeData(data) {
    const recentEvents = safeItems(data.recentEvents, 14);
    const premiumCutoff = Number(MIN_HIGH_VALUE_MUTEZ);
    const highValueRecent = safeItems(data.highValueRecent, 14)
        .filter((event) => eventValueNumber(event) >= premiumCutoff)
        .sort((a, b) => eventValueNumber(b) - eventValueNumber(a))
        .slice(0, 10);
    const liveAuctions = safeItems(data.liveAuctions, 6);
    const settlementAuctions = safeItems(data.settlementAuctions, 4);
    const sellOffers = safeItems(data.sellOffers, 6);
    const buyOffers = safeItems(data.buyOffers, 5);
    const expiringSoon = safeItems(data.expiringSoon, 8);
    const latestEvent = recentEvents[0] || highValueRecent[0] || null;
    const freshTimestamp = latestEvent?.block?.timestamp || data.block?.timestamp || new Date().toISOString();

    return {
        block: data.block || {},
        counts: {
            registrations24h: data.registrations24h?.totalCount || 0,
            renewals24h: data.renewals24h?.totalCount || 0,
            transfers24h: data.transfers24h?.totalCount || 0,
            subdomains24h: data.subdomains24h?.totalCount || 0,
            reverseRecords24h: data.reverseRecords24h?.totalCount || 0,
            marketplace7d: data.marketplace7d?.totalCount || 0,
            registrations7d: data.registrations7d?.totalCount || 0,
            allEvents: data.recentEvents?.totalCount || 0,
            activeAuctions: data.liveAuctions?.totalCount || 0,
            settlementAuctions: data.settlementAuctions?.totalCount || 0,
            sellOffers: data.sellOffers?.totalCount || 0,
            buyOffers: data.buyOffers?.totalCount || 0,
            expiringSoon: data.expiringSoon?.totalCount || 0,
            highValue30d: data.highValueRecent?.totalCount || 0
        },
        recentEvents,
        highValueRecent,
        liveAuctions,
        settlementAuctions,
        sellOffers,
        buyOffers,
        expiringSoon,
        fetchedAt: new Date().toISOString(),
        freshTimestamp
    };
}

function chamberStatus(data) {
    const events24h = Number(data?.counts?.registrations24h || 0)
        + Number(data?.counts?.renewals24h || 0)
        + Number(data?.counts?.transfers24h || 0)
        + Number(data?.counts?.subdomains24h || 0)
        + Number(data?.counts?.reverseRecords24h || 0);
    if (events24h >= 10 || Number(data?.counts?.marketplace7d || 0) >= 6) {
        return { label: 'Name rush', className: 'hot', detail: `${events24h} identity moves in 24h` };
    }
    if (Number(data?.counts?.activeAuctions || 0) > 0 || Number(data?.counts?.buyOffers || 0) > 0) {
        return { label: 'Market live', className: 'live', detail: 'auctions and offers are open' };
    }
    return { label: 'Identity pulse', className: 'steady', detail: 'fresh names and renewals are flowing' };
}

function featuredName(data) {
    const high = data?.highValueRecent?.find((event) => eventValue(event));
    const recentBuy = data?.recentEvents?.find((event) => event?.type === 'DOMAIN_BUY_EVENT' || event?.type === 'AUCTION_SETTLE_EVENT');
    const liveAuction = data?.liveAuctions?.[0];
    const settlementAuction = data?.settlementAuctions?.[0];
    const offer = data?.buyOffers?.[0] || data?.sellOffers?.[0];
    return data?.expiringSoon?.[0] || liveAuction || settlementAuction || high || recentBuy || offer || null;
}

function featuredNameText(item) {
    if (!item) return 'Names moving';
    return item.domainName || item.domain?.name || item.name || reverseName(item.sourceAddressReverseRecord) || 'Names moving';
}

function featuredReason(item) {
    if (!item) return 'fresh identity activity';
    if (item.type) {
        const value = eventValue(item);
        const priced = value ? ` · ${formatTez(value)}` : '';
        return `${eventTypeChip(item)} move${priced}`;
    }
    if (item.state === 'IN_PROGRESS') {
        return `top live auction · ${formatTez(item.highestBid?.amount || item.bidAmountSum)}`;
    }
    if (item.price) {
        return `${item.buyerAddress ? 'top buy offer' : 'top ask'} · ${formatTez(item.price)}`;
    }
    if (item.expiresAtUtc) {
        return `renewal cliff · drops in ${formatTimeDistance(item.expiresAtUtc)}`;
    }
    return 'fresh identity activity';
}

function isRegistrationEvent(event) {
    return event?.type === 'DOMAIN_BUY_EVENT' || event?.type === 'AUCTION_SETTLE_EVENT';
}

function recentRegistrations(data) {
    return (data?.recentEvents || []).filter(isRegistrationEvent);
}

function buildPulseMetrics(data) {
    const counts = data?.counts || {};
    return [
        ['24h names', String(Number(counts.registrations24h || 0) + Number(counts.renewals24h || 0)), 'registered + renewed'],
        ['Reverse', formatCount(counts.reverseRecords24h), '24h identity claims'],
        ['7d reg', formatCount(counts.registrations7d), 'new ownership'],
        ['Market', formatCount(counts.marketplace7d), '7d bids/offers'],
        ['Auctions', formatCount(counts.activeAuctions), 'live bidding'],
        ['30d drops', formatCount(counts.expiringSoon), 'renewal cliffs']
    ];
}

function buildChamberPulseMetrics(data) {
    const counts = data?.counts || {};
    return [
        ['24h names', String(Number(counts.registrations24h || 0) + Number(counts.renewals24h || 0)), 'registered + renewed'],
        ['24h reverse', formatCount(counts.reverseRecords24h), 'identity claims'],
        ['24h transfers', formatCount(counts.transfers24h), 'ownership moves'],
        ['7d registrations', formatCount(counts.registrations7d), 'fresh claims'],
        ['7d market', formatCount(counts.marketplace7d), 'bids/offers/settles'],
        ['Live auctions', formatCount(counts.activeAuctions), 'in progress'],
        ['Active asks', formatCount(counts.sellOffers), 'sell offers'],
        ['30d drops', formatCount(counts.expiringSoon), 'renewal cliffs']
    ];
}

function renderEntryMetric([label, value, note], index) {
    return `
        <div class="td-entry-metric" data-td-entry-metric="${index}">
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(value)}</strong>
            <em>${escapeHtml(note)}</em>
        </div>
    `;
}

function renderEntryTape(data) {
    const items = recentRegistrations(data).slice(0, 4);
    const fallback = (data?.recentEvents || []).slice(0, 4);
    const rows = items.length ? items : fallback;
    if (!items.length) {
        if (!fallback.length) return '<div class="td-entry-tape-empty">Waiting for the next Tezos Domains event.</div>';
    }
    return rows.map((event) => {
        const name = domainNameFromEvent(event);
        return `
            <div class="td-entry-tape-row" data-tone="${escapeHtml(eventTone(event))}">
                <strong>${escapeHtml(name)}</strong>
                <span>${escapeHtml(eventLabel(event))}</span>
            </div>
        `;
    }).join('');
}

function renderEntryCard(data) {
    const status = chamberStatus(data);
    const feature = featuredName(data);
    const featureName = featuredNameText(feature);
    const featureReason = featuredReason(feature);
    return `
        <button class="card-copy-link" type="button" data-copy-hash="#domains" aria-label="Copy Tezos Domains Chamber direct link" title="Copy Tezos Domains link">🔗</button>
        <div class="card-inner">
            <div class="card-front tezos-domains-entry-front">
                <div class="td-entry-main">
                    <h2 class="stat-label" id="tezos-domains-entry-title">Tezos Domains</h2>
                    <div class="td-entry-hero">
                        <span class="td-entry-mark" aria-hidden="true">.tez</span>
                        <strong id="tezos-domains-entry-feature">${escapeHtml(featureName)}</strong>
                    </div>
                    <div class="td-entry-feature-reason" id="tezos-domains-entry-feature-reason">${escapeHtml(featureReason)}</div>
                    <p class="stat-description">Live .tez market pulse for registrations, reverse-record claims, auctions, offers, and 30-day renewal cliffs.</p>
                    <div class="chamber-entry-status live" id="tezos-domains-entry-status"><span class="entry-live-dot"></span>${escapeHtml(status.label)} · ${escapeHtml(status.detail)}</div>
                </div>
                <div class="td-entry-metrics" aria-label="Tezos Domains chamber pulse">
                    ${buildPulseMetrics(data).map(renderEntryMetric).join('')}
                </div>
                <div class="td-entry-tape" id="tezos-domains-entry-tape" aria-label="Recent Tezos Domains events">
                    ${renderEntryTape(data)}
                </div>
            </div>
            <div class="card-back" aria-hidden="true">
                <h2 class="stat-label">Tezos Domains</h2>
                <div class="stat-value">.tez</div>
                <p class="stat-description">Open live name activity.</p>
            </div>
        </div>
    `;
}

function updateEntryCard(data) {
    const card = document.getElementById('tezos-domains-entry-card');
    if (!card || !data) return;
    const status = chamberStatus(data);
    card.classList.toggle('chamber-entry-risk', status.className === 'hot');
    card.classList.toggle('chamber-entry-live', status.className !== 'hot');
    const feature = card.querySelector('#tezos-domains-entry-feature');
    const featured = featuredName(data);
    if (feature) feature.textContent = featuredNameText(featured);
    const featureReasonEl = card.querySelector('#tezos-domains-entry-feature-reason');
    if (featureReasonEl) featureReasonEl.textContent = featuredReason(featured);
    const statusEl = card.querySelector('#tezos-domains-entry-status');
    if (statusEl) quietlySyncHtml(statusEl, `<span class="entry-live-dot"></span>${escapeHtml(status.label)} · ${escapeHtml(status.detail)}`);
    const metricEls = card.querySelectorAll('.td-entry-metric');
    buildPulseMetrics(data).forEach((metric, index) => {
        const el = metricEls[index];
        if (!el) return;
        const [label, value, note] = metric;
        const labelEl = el.querySelector('span');
        const valueEl = el.querySelector('strong');
        const noteEl = el.querySelector('em');
        if (labelEl) labelEl.textContent = label;
        if (valueEl) valueEl.textContent = value;
        if (noteEl) noteEl.textContent = note;
    });
    const tape = card.querySelector('#tezos-domains-entry-tape');
    if (tape) quietlySyncHtml(tape, renderEntryTape(data));
    card.dataset.updatedLabel = formatFreshnessStamp(data.freshTimestamp, { source: 'Tezos Domains' });
    card.classList.toggle('chamber-data-stale', Date.now() - new Date(data.freshTimestamp).getTime() > STALE_MS);
    window.syncChamberEntryFooters?.(card);
}

function renderMetric(label, value, note = '') {
    return `
        <div class="td-pulse-metric">
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(value)}</strong>
            ${note ? `<em>${escapeHtml(note)}</em>` : ''}
        </div>
    `;
}

function lookupStatus(result) {
    const registered = Boolean(result.domain?.owner || result.domain?.tokenId || result.domain?.expiresAtUtc);
    if (result.currentAuction) {
        return {
            tone: 'market',
            label: 'Auction live',
            detail: `${formatCount(result.currentAuction.bidCount || 0)} bid${Number(result.currentAuction.bidCount) === 1 ? '' : 's'} · ends ${formatDate(result.currentAuction.endsAtUtc)}`
        };
    }
    if (result.currentOffer) {
        return {
            tone: 'market',
            label: 'Listed',
            detail: `${formatTez(result.currentOffer.price)} ask · expires ${formatDate(result.currentOffer.expiresAtUtc)}`
        };
    }
    if (registered) {
        return {
            tone: 'registered',
            label: 'Registered',
            detail: result.domain?.expiresAtUtc ? `expires ${formatDate(result.domain.expiresAtUtc)}` : 'owned name'
        };
    }
    return {
        tone: 'available',
        label: 'Looks available',
        detail: 'No active record, auction, or sell offer returned'
    };
}

function renderLookupField(label, value, note = '') {
    if (!value) return '';
    return `
        <div class="td-lookup-field">
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(value)}</strong>
            ${note ? `<em>${escapeHtml(note)}</em>` : ''}
        </div>
    `;
}

function normalizeLookupData(name, data) {
    return {
        name,
        block: data.block || {},
        domain: data.domain || null,
        currentAuction: data.currentAuction || null,
        currentOffer: data.currentOffer || null,
        buyOffers: {
            totalCount: data.buyOffers?.totalCount || 0,
            items: safeItems(data.buyOffers, 3)
        },
        recentEvents: {
            totalCount: data.recentEvents?.totalCount || 0,
            items: safeItems(data.recentEvents, 4)
        }
    };
}

function renderLookupResult(state = lookupState) {
    const status = state.status || 'idle';
    if (status === 'loading') {
        return `
            <div class="td-lookup-result loading" data-text-pending="true" id="tezos-domains-lookup-result">
                <span class="td-lookup-state">Checking ${escapeHtml(state.name)}...</span>
            </div>
        `;
    }
    if (status === 'error') {
        return `
            <div class="td-lookup-result error" id="tezos-domains-lookup-result">
                <span class="td-lookup-state">Lookup paused</span>
                <p>${escapeHtml(state.error || 'Tezos Domains did not return a usable answer.')}</p>
            </div>
        `;
    }
    if (status !== 'success' || !state.result) {
        return `
            <div class="td-lookup-result idle" id="tezos-domains-lookup-result">
                <span class="td-lookup-state">Type a name to check availability, owner, offers, auctions, and recent moves.</span>
            </div>
        `;
    }

    const result = state.result;
    const statusInfo = lookupStatus(result);
    const owner = actorLabel(result.domain?.owner, result.domain?.ownerReverseRecord);
    const resolved = result.domain?.address || reverseName(result.domain?.addressReverseRecord);
    const topBuyOffer = result.buyOffers.items[0];
    const auction = result.currentAuction;
    const recent = result.recentEvents.items.slice(0, 2);
    const actionLabel = statusInfo.tone === 'available' ? 'Register on Tezos Domains' : 'View on Tezos Domains';
    const fields = [
        renderLookupField('Status', statusInfo.label, statusInfo.detail),
        renderLookupField('Owner', result.domain?.owner ? owner : '', result.domain?.owner || ''),
        renderLookupField('Resolves to', resolved, result.domain?.address ? 'address record' : ''),
        renderLookupField('Expires', result.domain?.expiresAtUtc ? formatTimeDistance(result.domain.expiresAtUtc) : '', formatDate(result.domain?.expiresAtUtc)),
        renderLookupField('Live bid', auction ? formatTez(auction.highestBid?.amount || auction.bidAmountSum) : '', auction ? actorLabel(auction.highestBid?.bidder, auction.highestBid?.bidderReverseRecord) : ''),
        renderLookupField('Top buy offer', topBuyOffer ? formatTez(topBuyOffer.price) : '', topBuyOffer ? actorLabel(topBuyOffer.buyerAddress, topBuyOffer.buyerAddressReverseRecord) : '')
    ].filter(Boolean).join('');

    return `
        <div class="td-lookup-result success" id="tezos-domains-lookup-result" data-tone="${escapeHtml(statusInfo.tone)}">
            <div class="td-lookup-head">
                <div>
                    <span class="td-lookup-state">${escapeHtml(statusInfo.label)}</span>
                    <strong>${escapeHtml(result.name)}</strong>
                    <p>${escapeHtml(statusInfo.detail)}. Open the dApp for current registration pricing and wallet actions.</p>
                </div>
                <div class="td-lookup-actions">
                    <a class="glass-button td-primary-link" href="${escapeHtml(domainUrl(result.name))}" target="_blank" rel="noopener">${escapeHtml(actionLabel)}</a>
                    <a class="glass-button" href="${escapeHtml(ledgerFlowUrl(result.name))}">Ledger Flow</a>
                </div>
            </div>
            <div class="td-lookup-fields">${fields}</div>
            ${recent.length ? `<div class="td-lookup-recent">${renderEventRows(recent, '')}</div>` : ''}
        </div>
    `;
}

function renderLookupPanel() {
    const value = lookupState.name || '';
    return `
        <section class="td-command-panel td-lookup-panel chamber-anim-fade" style="animation-delay:60ms">
            <div class="td-command-copy">
                <span class="td-kicker">Name rush scanner</span>
                <h3>Check a .tez name</h3>
            </div>
            <form class="td-lookup-form" id="tezos-domains-lookup-form" autocomplete="off">
                <input id="tezos-domains-lookup-input" class="td-lookup-input" name="tezos-domain" type="search" inputmode="url" placeholder="builder or builder.tez" value="${escapeHtml(value)}" aria-label="Check a Tezos Domains name">
                <button class="glass-button td-primary-link" type="submit">Check</button>
            </form>
            ${renderLookupResult(lookupState)}
            <div class="td-command-actions">
                <a class="glass-button" href="https://app.tezos.domains/" target="_blank" rel="noopener">Open dApp</a>
                <a class="glass-button" href="https://developers.tezos.domains/integrating-tezos-domains/graphql" target="_blank" rel="noopener">Docs</a>
            </div>
        </section>
    `;
}

function updateLookupResult(root = document) {
    const result = root.querySelector?.('#tezos-domains-lookup-result');
    if (result && document.visibilityState === 'visible') quietlySyncElement(result, renderLookupResult(lookupState));
}

async function runDomainLookup(value, { silentEmpty = false } = {}) {
    if (document.visibilityState !== 'visible' || !document.getElementById('tezos-domains-modal')?.classList.contains('active')) return;
    const token = ++lookupToken;
    const { name, error } = normalizeDomainInput(value);
    if (!name) {
        lookupState = { status: 'idle', name: '' };
        updateLookupResult(document);
        return;
    }
    if (error) {
        if (silentEmpty && String(value || '').trim().length < 3) return;
        lookupState = { status: 'error', name, error };
        updateLookupResult(document);
        return;
    }

    lookupState = { status: 'loading', name };
    updateLookupResult(document);
    try {
        const data = await fetchTezosDomainsGraphql(gqlNameLookupQuery(name));
        if (token !== lookupToken) return;
        lookupState = { status: 'success', name, result: normalizeLookupData(name, data) };
        updateLookupResult(document);
    } catch (error) {
        if (token !== lookupToken) return;
        lookupState = { status: 'error', name, error: error?.message || 'Lookup failed.' };
        updateLookupResult(document);
    }
}

function renderEventRows(events, empty = 'No matching Tezos Domains events returned.') {
    if (!events?.length) return `<div class="td-empty">${escapeHtml(empty)}</div>`;
    return events.map((event) => {
        const name = domainNameFromEvent(event);
        const op = event.operationGroupHash;
        const key = eventKey(event);
        const tone = eventTone(event);
        return `
            <article class="td-event-row" data-quiet-key="${escapeHtml(key)}" data-tone="${escapeHtml(tone)}" data-event-key="${escapeHtml(key)}">
                <div class="td-event-main">
                    <a class="td-name-link" href="${escapeHtml(domainUrl(name))}" target="_blank" rel="noopener">${escapeHtml(name)}</a>
                    <span class="td-type-chip" data-tone="${escapeHtml(tone)}">${escapeHtml(eventTypeChip(event))}</span>
                </div>
                <span class="td-event-action">${escapeHtml(eventLabel(event))}</span>
                <small>by ${escapeHtml(actorLabel(event.sourceAddress, event.sourceAddressReverseRecord))} · <span${liveAgeAttr(event.block?.timestamp)}>${escapeHtml(formatAge(event.block?.timestamp))}</span></small>
                ${op ? `<a class="td-op-link" href="${escapeHtml(tzktOperationUrl(op))}" target="_blank" rel="noopener">${escapeHtml(shortHash(op))}</a>` : ''}
            </article>
        `;
    }).join('');
}

function renderAuctionRows(rows, empty = 'No live auctions are bidding right now.') {
    if (!rows?.length) return `<div class="td-empty">${escapeHtml(empty)}</div>`;
    return rows.map((auction) => {
        const live = auction.state === 'IN_PROGRESS';
        const overdue = !live && new Date(auction.endsAtUtc).getTime() < Date.now();
        const kind = live ? 'auction' : overdue ? 'settle-overdue' : 'settle';
        const timing = live
            ? `<span${liveCountdownAttr(auction.endsAtUtc, { prefix: 'ends in ', ended: 'ended' })}>${escapeHtml(`ends in ${formatTimeDistance(auction.endsAtUtc)}`)}</span>`
            : overdue
                ? `<span>settle window passed ${escapeHtml(formatDate(auction.endsAtUtc))} · <b${liveDurationSinceAttr(auction.endsAtUtc, { suffix: ' overdue', seconds: false })}>${escapeHtml(`${formatElapsedDuration(auction.endsAtUtc)} overdue`)}</b></span>`
                : `<span>settle window · ${escapeHtml(formatDate(auction.endsAtUtc))}</span>`;
        return `
        <article class="td-market-row" data-kind="${escapeHtml(kind)}">
            <a class="td-name-link" href="${escapeHtml(domainUrl(auction.domainName))}" target="_blank" rel="noopener">${escapeHtml(auction.domainName)}</a>
            <strong>${escapeHtml(formatTez(auction.highestBid?.amount || auction.bidAmountSum))}</strong>
            ${timing}
            <small>${escapeHtml(formatCount(auction.bidCount))} bid${Number(auction.bidCount) === 1 ? '' : 's'} · by ${escapeHtml(actorLabel(auction.highestBid?.bidder, auction.highestBid?.bidderReverseRecord))}</small>
        </article>
    `;
    }).join('');
}

function isAspirationalAsk(offer) {
    return Number(offer?.price || 0) >= ASPIRATIONAL_ASK_MUTEZ;
}

function renderOfferRow(offer, kind, options = {}) {
    const actor = kind === 'buy'
        ? actorLabel(offer.buyerAddress, offer.buyerAddressReverseRecord)
        : actorLabel(offer.sellerAddress, offer.sellerAddressReverseRecord);
    const kindLabel = options.kindLabel || kind;
    const expires = offer.expiresAtUtc
        ? `<span${liveCountdownAttr(offer.expiresAtUtc, { prefix: 'expires in ', ended: 'expired', seconds: false })}>${escapeHtml(`expires in ${formatTimeDistance(offer.expiresAtUtc)}`)}</span>`
        : '<span>no expiry</span>';
    return `
        <article class="td-market-row" data-kind="${escapeHtml(kindLabel)}">
            <a class="td-name-link" href="${escapeHtml(domainUrl(offer.domain?.name))}" target="_blank" rel="noopener">${escapeHtml(offer.domain?.name || 'unknown.tez')}</a>
            <strong>${escapeHtml(formatTez(offer.price))}</strong>
            ${expires}
            <small>${escapeHtml(kind === 'buy' ? 'buyer' : 'seller')}: ${escapeHtml(actor)}</small>
        </article>
    `;
}

function renderSellOfferRows(rows) {
    if (!rows?.length) return '<div class="td-empty">No active sell offers returned.</div>';
    const realistic = rows.filter((offer) => !isAspirationalAsk(offer));
    const aspirational = rows.filter(isAspirationalAsk);
    const leadAsk = rows[0];
    const verdict = aspirational.length
        ? `${formatCount(aspirational.length)} aspirational ask${aspirational.length === 1 ? '' : 's'} above 100K XTZ are separated from the market signal.`
        : `Highest visible ask is ${formatTez(leadAsk?.price)}.`;
    return `
        <div class="td-market-verdict">${escapeHtml(verdict)}</div>
        ${(realistic.length ? realistic : []).map((offer) => renderOfferRow(offer, 'sell')).join('')}
        ${aspirational.length ? `
            <div class="td-aspirational-group">
                <span>Aspirational asks</span>
                ${aspirational.map((offer) => renderOfferRow(offer, 'sell', { kindLabel: 'aspirational' })).join('')}
            </div>
        ` : ''}
    `;
}

function renderOfferRows(rows, kind) {
    if (kind === 'sell') return renderSellOfferRows(rows);
    if (!rows?.length) return `<div class="td-empty">No active ${escapeHtml(kind)} offers returned.</div>`;
    return rows.map((offer) => renderOfferRow(offer, kind)).join('');
}

function renderExpiringRows(rows) {
    if (!rows?.length) return '<div class="td-empty">No soon-expiring .tez names returned.</div>';
    return rows.map((domain) => `
        <article class="td-expiry-row">
            <a class="td-name-link" href="${escapeHtml(domainUrl(domain.name))}" target="_blank" rel="noopener">${escapeHtml(domain.name)}</a>
            <strong${liveCountdownAttr(domain.expiresAtUtc, { prefix: 'drops in ', ended: 'renewal window passed' })}>${escapeHtml(`drops in ${formatTimeDistance(domain.expiresAtUtc)}`)}</strong>
            <span>${escapeHtml(formatDate(domain.expiresAtUtc))}</span>
            <small>owned by ${escapeHtml(actorLabel(domain.owner, domain.ownerReverseRecord))}</small>
        </article>
    `).join('');
}

function renderRegistrationRows(events) {
    if (!events?.length) return '<div class="td-empty">No fresh registrations in the latest event page; broader identity tape below.</div>';
    return renderEventRows(events, 'No fresh registrations in the latest event page.');
}

function renderUrgentSurface(data) {
    const expiring = (data.expiringSoon || []).slice(0, 5);
    const liveAuctions = (data.liveAuctions || []).slice(0, 4);
    const recentSettlementCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const settlement = (data.settlementAuctions || [])
        .filter((auction) => new Date(auction.endsAtUtc).getTime() >= recentSettlementCutoff)
        .slice(0, 3);
    const auctionRows = [...liveAuctions, ...settlement];
    const urgentCount = expiring.length + auctionRows.length;
    const verdict = urgentCount
        ? `${urgentCount} urgent surface${urgentCount === 1 ? '' : 's'}: renewal cliffs first, live bidding second.`
        : 'No expiring or auction names returned in the current chamber sample.';
    return `
        <section id="td-urgent" class="td-urgent-surface chamber-anim-fade" style="animation-delay:118ms" aria-label="Urgent Tezos Domains market surface">
            <div class="td-urgent-head">
                <div>
                    <span class="td-kicker">Urgency tape</span>
                    <h3>Expiring soon, auctions live, recent settlement windows open.</h3>
                </div>
                <strong>${escapeHtml(verdict)}</strong>
            </div>
            <div class="td-urgent-grid">
                <div class="td-urgent-column">
                    <div class="td-panel-title">Expiring Soon <span>names another owner may chase</span></div>
                    <div class="td-expiry-list td-urgent-list">${renderExpiringRows(expiring)}</div>
                </div>
                <div class="td-urgent-column">
                    <div class="td-panel-title">Auction Heat <span>live bids, then recent settlement windows</span></div>
                    <div class="td-market-list td-urgent-list">
                        ${liveAuctions.length ? renderAuctionRows(liveAuctions) : ''}
                        ${settlement.length ? renderAuctionRows(settlement) : ''}
                        ${!auctionRows.length ? '<div class="td-empty">No live or settle-ready auctions returned.</div>' : ''}
                    </div>
                </div>
            </div>
        </section>
    `;
}

function renderLegend() {
    const items = [
        ['register', 'register'],
        ['renewal', 'renew'],
        ['identity', 'reverse / transfer'],
        ['market', 'ask / bid / auction']
    ];
    return `
        <div class="td-event-legend chamber-anim-fade" style="animation-delay:105ms" aria-label="Tezos Domains event legend">
            ${items.map(([tone, label]) => `<span><i data-tone="${escapeHtml(tone)}"></i>${escapeHtml(label)}</span>`).join('')}
        </div>
    `;
}

function renderPanelVerdict(text) {
    return `<div class="td-panel-verdict">${escapeHtml(text)}</div>`;
}

function renderChamber(data) {
    const status = chamberStatus(data);
    const featured = featuredName(data);
    const feature = featuredNameText(featured);
    const registrationEvents = recentRegistrations(data);
    const registrationCount = registrationEvents.length;
    const premiumCount = data.highValueRecent?.length || 0;
    const liveAuctionCount = data.counts.activeAuctions;
    const settlementCount = data.counts.settlementAuctions;
    const dropCount = Number(data.counts?.expiringSoon || 0);
    const loadedDropCount = data.expiringSoon?.length || 0;
    return `
        <div class="chamber-header lb-header tezos-domains-header chamber-anim-fade">
            <div class="lb-system-strip tezos-domains-system-strip">
                <span class="lb-system-brand">Tezos Domains</span>
                <span>identity market</span>
                <span>live .tez market</span>
                <span class="td-block-chip">block ${escapeHtml(formatCount(data.block?.level || 0))}</span>
            </div>
            <div class="chamber-title-row">
                    <h2 id="tezos-domains-title" class="chamber-title">Tezos Domains Chamber</h2>
                <span class="chamber-badge tezos-domains-badge ${escapeHtml(status.className)}">${escapeHtml(status.label)}</span>
            </div>
            <div class="chamber-proposal-info">
                <div class="proposal-name">${escapeHtml(feature)}</div>
                <div class="proposal-hash">${escapeHtml(featuredReason(featured))} · ${escapeHtml(status.detail)} · latest <span${liveAgeAttr(data.freshTimestamp)}>${escapeHtml(formatAge(data.freshTimestamp))}</span></div>
            </div>
        </div>

        ${renderLookupPanel()}
        ${renderChamberVerdict({
            key: 'domains', state: 'observed',
            sentence: `${formatCount(liveAuctionCount)} live ${liveAuctionCount === 1 ? 'auction' : 'auctions'}. ${formatCount(registrationCount)} ${registrationCount === 1 ? 'registration' : 'registrations'} among the latest ${formatCount(data.recentEvents.length)} events shown.`,
            note: 'The event list covers a variable period. The 24-hour count includes registrations and auction settlements.',
            receipts: [['Live auctions', liveAuctionCount], ['Registrations in 24h', data.counts.registrations24h]],
            timestamp: data.freshTimestamp, clockLabel: 'Latest event'
        })}
        <nav class="chamber-context-nav" aria-label="Domains sections"><button type="button" data-chamber-scroll-to="td-urgent">Urgent names</button><button type="button" data-chamber-scroll-to="td-asks">Ask prices</button><button type="button" data-chamber-scroll-to="td-bids">Bid offers</button><button type="button" data-chamber-scroll-to="td-history">Recent events</button></nav>

        <section class="td-pulse-grid chamber-anim-fade" style="animation-delay:90ms" aria-label="Tezos Domains pulse metrics">
            ${buildChamberPulseMetrics(data).map(([label, value, note]) => renderMetric(label, value, note)).join('')}
        </section>
        ${renderLegend()}
        ${renderUrgentSurface(data)}

        <div class="td-main-grid">
            <section id="td-history" class="td-panel td-panel-wide chamber-anim-fade" style="animation-delay:120ms">
                <div class="td-panel-title">Live Registration Feed <span>new claims and settled auctions</span></div>
                ${renderPanelVerdict(registrationCount ? `${registrationCount} fresh registration${registrationCount === 1 ? '' : 's'} in the latest event page.` : 'No new registrations in the latest event page; broader identity moves are below.')}
                <div class="td-event-list td-registration-feed">${renderRegistrationRows(registrationEvents)}</div>
            </section>

            <section class="td-panel chamber-anim-fade" style="animation-delay:135ms">
                <div class="td-panel-title">Identity Tape <span>records, renewals, offers, transfers</span></div>
                <div class="td-event-list td-compact-list">${renderEventRows(data.recentEvents, 'No matching Tezos Domains events returned.')}</div>
            </section>

            <section class="td-panel chamber-anim-fade" style="animation-delay:150ms">
                <div class="td-panel-title">Premium Moves <span>30d moves at 25 XTZ+</span></div>
                ${renderPanelVerdict(`${premiumCount} premium moves in the current sample; each row now names the event type.`)}
                <div class="td-event-list td-compact-list">${renderEventRows(data.highValueRecent, 'No premium moves above 25 XTZ in the current sample.')}</div>
            </section>

            <section class="td-panel chamber-anim-fade" style="animation-delay:180ms">
                <div class="td-panel-title">Auctions <span>live bids, then settlement backlog</span></div>
                ${renderPanelVerdict(`Showing ${data.liveAuctions.length} of ${formatCount(liveAuctionCount)} live auctions and ${data.settlementAuctions.length} of ${formatCount(settlementCount)} settlement windows.`)}
                <div class="td-market-list">
                    ${renderAuctionRows(data.liveAuctions)}
                    ${renderAuctionRows(data.settlementAuctions, 'No settlement backlog returned.')}
                </div>
            </section>

            <section id="td-asks" class="td-panel chamber-anim-fade" style="animation-delay:210ms">
                <div class="td-panel-title">Sell Wall <span>highest active asks</span></div>
                <div class="td-market-list">${renderOfferRows(data.sellOffers, 'sell')}</div>
            </section>

            <section id="td-bids" class="td-panel chamber-anim-fade" style="animation-delay:240ms">
                <div class="td-panel-title">Want List <span>active buy offers</span></div>
                <div class="td-market-list">${renderOfferRows(data.buyOffers, 'buy')}</div>
            </section>

            <section class="td-panel chamber-anim-fade" style="animation-delay:270ms">
                <div class="td-panel-title">30d Drops <span>names nearing renewal pressure</span></div>
                ${renderPanelVerdict(`Showing the nearest ${loadedDropCount} of ${dropCount} name${dropCount === 1 ? '' : 's'} in the 30-day renewal cliff; countdowns name the action.`)}
                <div class="td-expiry-list">${renderExpiringRows(data.expiringSoon)}</div>
            </section>
        </div>

        <div class="chamber-footer tezos-domains-footer chamber-anim-fade" style="animation-delay:320ms">
            <span>Source: Tezos Domains GraphQL</span>
            <span class="chamber-footer-sep">·</span>
            <span>Latest indexer block ${escapeHtml(formatCount(data.block?.level || 0))}</span>
            <span class="chamber-footer-sep">·</span>
            <a class="panel-direct-link" href="/domains/" aria-label="Direct link to Tezos Domains Chamber">Direct: /domains/</a>
        </div>
    `;
}

function wireChamberControls(root) {
    root.querySelectorAll('.td-name-link, .td-op-link, .td-command-actions a, .panel-direct-link').forEach((link) => {
        if (link.dataset.tdLinkWired) return;
        link.dataset.tdLinkWired = '1';
        link.addEventListener('click', (event) => event.stopPropagation());
    });
    const form = root.querySelector('#tezos-domains-lookup-form');
    const input = root.querySelector('#tezos-domains-lookup-input');
    if (form && input && !form.dataset.tdLookupWired) {
        form.dataset.tdLookupWired = '1';
        const debouncedLookup = debounce(() => {
            if (input.isConnected && lookupState.name !== normalizeDomainInput(input.value).name) {
                runDomainLookup(input.value, { silentEmpty: true });
            }
        }, 420);
        input.addEventListener('input', debouncedLookup);
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            runDomainLookup(input.value);
        });
    }
}

function mayReadEntry() {
    return document.visibilityState === 'visible' && !document.getElementById('tezos-domains-modal')?.classList.contains('active');
}

async function refreshEntryCard() {
    if (!mayReadEntry()) return;
    try {
        const data = await fetchTezosDomainsData();
        if (!mayReadEntry()) return;
        updateEntryCard(data);
        dispatchTezosDomainsHotSignals(data);
    } catch (error) {
        if (!mayReadEntry()) return;
        console.debug('Tezos Domains entry refresh failed', error);
        const card = document.getElementById('tezos-domains-entry-card');
        if (card) {
            card.dataset.updatedLabel = 'Tezos Domains · refresh failed';
            card.classList.add('chamber-data-stale');
            window.syncChamberEntryFooters?.(card);
        }
    }
}

// A bounded tape can prepend and retire rows at once without changing height.
// Keep the same visible event in place in the room and each nested tape.
function syncDomains(body, data) {
    const room = getChamberScrollContainer(body);
    const anchors = [room, ...body.querySelectorAll('.td-compact-list')].map(scroller => {
        const top = scroller.getBoundingClientRect().top;
        const rows = scroller === room
            ? '.td-registration-feed .td-event-row, .td-main-grid > .td-panel:not(#td-history), .tezos-domains-footer'
            : '.td-event-row';
        const row = [...scroller.querySelectorAll(rows)].find(item => {
            const rect = item.getBoundingClientRect();
            return rect.top < top + scroller.clientHeight && rect.bottom > top;
        });
        return row && { scroller, row, offset: row.getBoundingClientRect().top - top };
    });
    quietlySyncHtml(body, renderChamber(data));
    for (const anchor of anchors) {
        if (!anchor?.row.isConnected) continue;
        const { scroller, row, offset } = anchor;
        const delta = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - offset;
        if (Math.abs(delta) >= 1) scroller.scrollTop += delta;
    }
}

async function refreshChamber({ initial = false, isCurrent = () => true } = {}) {
    const overlay = document.getElementById('tezos-domains-modal');
    const body = overlay?.querySelector('.tezos-domains-body');
    const request = ++chamberRequest;
    const current = () => request === chamberRequest && isCurrent() && document.visibilityState === 'visible'
        && overlay?.classList.contains('active');
    if (!body || !current()) return;
    const lookup = lookupState;
    const refreshName = !initial && (lookup.status === 'success' || lookup.deferred);
    try {
        const [data, result] = await Promise.all([
            fetchTezosDomainsData(),
            refreshName ? fetchTezosDomainsGraphql(gqlNameLookupQuery(lookup.name)) : null
        ]);
        if (!current()) return;
        if (refreshName && lookup === lookupState) {
            if (!result?.block?.level) throw new Error('Tezos Domains lookup delayed');
            lookupState = { status: 'success', name: lookup.name, result: normalizeLookupData(lookup.name, result) };
        }
        dispatchTezosDomainsHotSignals(data);
        if (initial || !body.querySelector('.tezos-domains-header')) body.innerHTML = renderChamber(data);
        else syncDomains(body, data);
        wireChamberControls(body);
        startLiveTimeTicker(body);
        updateEntryCard(data);
    } catch (error) {
        if (!current()) return;
        console.warn('Tezos Domains chamber refresh failed', error);
        const badge = body.querySelector('.tezos-domains-badge');
        if (badge && !initial) {
            quietlySyncHtml(badge, 'Delayed');
            return;
        }
        body.innerHTML = `
            <div class="chamber-error">
                <div class="chamber-error-icon">.tez</div>
                <h3>Tezos Domains data is unavailable</h3>
                <p>${escapeHtml(error?.message || 'The GraphQL endpoint did not answer.')}</p>
                <button class="chamber-retry-btn" id="tezos-domains-retry">Retry</button>
            </div>
        `;
        body.querySelector('#tezos-domains-retry')?.addEventListener('click', () => refreshChamber({ initial: true }));
    }
}

function startEntryRefresh() {
    if (entryTimer) return;
    entryTimer = window.setInterval(refreshEntryCard, ENTRY_REFRESH_MS);
    document.addEventListener('visibilitychange', refreshEntryCard);
}

export async function openTezosDomainsChamber(initialName = '', { isCurrent = () => true } = {}) {
    if (!isCurrent()) return;
    await ensureTezosDomainsStyles();
    if (!isCurrent()) return;
    lookupToken++;
    const normalizedInitial = normalizeDomainInput(initialName);
    if (normalizedInitial.name && !normalizedInitial.error) {
        lookupState = { status: 'loading', name: normalizedInitial.name, deferred: true };
    } else if (!initialName) {
        lookupState = { status: 'idle', name: '' };
    }
    let overlay = document.getElementById('tezos-domains-modal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'tezos-domains-modal';
        overlay.className = 'modal-overlay chamber-overlay lb-overlay tezos-domains-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        overlay.innerHTML = `
            <div class="modal-content modal-large chamber-content lb-content tezos-domains-content" role="dialog" aria-modal="true" aria-labelledby="tezos-domains-title">
                <button class="modal-close chamber-close" type="button" aria-label="Close Tezos Domains Chamber">&times;</button>
                <div class="chamber-body lb-body tezos-domains-body">
                    <div class="chamber-loading">
                        <div class="chamber-loading-text">Opening Tezos Domains Chamber...</div>
                        <div class="chamber-loading-bar"><div class="chamber-loading-fill"></div></div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        overlay.querySelector('.chamber-close')?.addEventListener('click', closeTezosDomainsChamber);
        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) closeTezosDomainsChamber();
        });
    }

    overlay.classList.add('active');
    activateChamberDialog(overlay, {
        close: closeTezosDomainsChamber,
        dialogSelector: '.tezos-domains-content',
        titleId: 'tezos-domains-title',
        label: 'Tezos Domains Chamber'
    });
    savedBodyOverflow = document.body.style.overflow;
    savedHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    stopDomainsPolling?.();
    stopDomainsPolling = startChamberPolling({
        intervalMs: CHAMBER_REFRESH_MS,
        isOpen: () => overlay.classList.contains('active'),
        refresh: refreshChamber
    });
    await refreshChamber({ initial: true, isCurrent });
    if (!isCurrent() || !overlay.classList.contains('active')) return;
    if (normalizedInitial.name && !normalizedInitial.error) {
        runDomainLookup(normalizedInitial.name);
    } else if (normalizedInitial.error) {
        lookupState = { status: 'error', name: normalizedInitial.name, error: normalizedInitial.error };
        updateLookupResult(document);
    }
}

export function closeTezosDomainsChamber() {
    const overlay = document.getElementById('tezos-domains-modal');
    if (!requestChamberClose(overlay)) return;
    lookupToken++;
    chamberRequest++;
    stopDomainsPolling?.();
    stopDomainsPolling = null;
    if (overlay) {
        overlay.classList.remove('active');
        deactivateChamberDialog(overlay);
    }
    document.body.style.overflow = savedBodyOverflow || '';
    document.documentElement.style.overflow = savedHtmlOverflow || '';
}

function wireEntryCard(card) {
    if (!card || card.dataset.tezosDomainsWired) return;
    card.dataset.tezosDomainsWired = '1';
    wireChamberLauncher(card, {
        open: openTezosDomainsChamber,
        label: 'Open Tezos Domains Chamber',
        titleSelector: '#tezos-domains-entry-title, .stat-label'
    });
}

export function initTezosDomainsChamber() {
    ensureTezosDomainsStyles().catch((error) => console.warn('Tezos Domains styles unavailable', error));
    const grid = document.getElementById('chambers-grid');
    if (!grid) return;
    let card = document.getElementById('tezos-domains-entry-card');
    if (!card) {
        card = document.createElement('div');
        card.id = 'tezos-domains-entry-card';
        card.className = 'stat-card chamber-entry-card chamber-entry-wide tezos-domains-entry-card chamber-entry-live';
        card.innerHTML = renderEntryCard({
            counts: {},
            recentEvents: [],
            highValueRecent: [],
            liveAuctions: [],
            sellOffers: [],
            buyOffers: [],
            expiringSoon: [],
            block: {},
            freshTimestamp: new Date().toISOString()
        });
        grid.appendChild(card);
    }
    wireEntryCard(card);
    window.openTezosDomainsChamber = openTezosDomainsChamber;
    window.closeTezosDomainsChamber = closeTezosDomainsChamber;
    refreshEntryCard();
    startEntryRefresh();
}
