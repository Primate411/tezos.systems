/**
 * Plain explanations of live governance proposals, reviewed against each
 * author's own text. A proposal without one is said to have none: never
 * generate or infer an explanation. Update `checked` after a real re-read.
 */
const VIENNA_POST = { label: 'Authors’ announcement', href: 'https://research-development.nomadic-labs.com/vienna-announcement.html' };
const VIENNA_THREAD = { label: 'Discussion on Tezos Agora', href: 'https://forum.tezosagora.org/t/vienna-two-tezos-protocol-proposals-to-stay-ahead-of-quantum-and-ai-threats/7301' };
const VIENNA_CHANGELOG = { label: 'Full technical changelog', href: 'https://octez.tezos.com/docs/protocols/027_v027.html' };

export const STANDARD_DRAFTS = [{
    id: 'post-quantum-accounts',
    name: 'Post-quantum accounts',
    status: 'Draft standard, not a vote',
    answer: 'You could change the keys that protect your account, including to ones a quantum computer should not break, and keep the same address.',
    points: [
        ['What changes', 'Today a tz1 to tz4 address is made from one key, so a new key means a new address. In this draft an account holds a list of keys that you can add to, replace or remove.'],
        ['New kind of address', 'New accounts can start with tza. They work this way from the first day and can receive XTZ before they are set up.'],
        ['The rescue key', 'Each such account registers one spare key in advance. It cannot sign payments and cannot recover a key you lose. It lets you prove an account is yours if the network ever has to retire a broken kind of key.'],
        ['What you need to do', 'Nothing yet. Upgrading an account is a choice, and wallets have to support it first. Be careful with anyone who asks for your secret phrase to “make you quantum-safe”.'],
        ['Where it stands', 'It is an early preview by Arthur Breitman and can still change. Bakers do not vote on it directly: the Vienna proposals would bring part of it to Tezos, with a different kind of rescue key.']
    ],
    sources: [{ label: 'Read the draft (TZIP merge request 228)', href: 'https://gitlab.com/tezos/tzip/-/merge_requests/228' }],
    checked: '2026-12-27',
    // Shown while any proposal that would carry it is in the running.
    carriedBy: ['PsViennaAZVMmEM7Fm8VfaY6fyRkyLiN7Cv96jM2yJywf24zK1N', 'PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc']
}];

const VIENNA_CORE = [
    ['For your account', 'You could move an account to new keys, including post-quantum ones, without changing its address. Accounts that do so must register a rescue key.'],
    ['For bakers', 'A stolen consensus key could no longer be used to empty the baker’s account, because the operation that allows it is removed. A new optional consensus key type is added; it is not post-quantum.']
];
const VIENNA_CAUTION = 'The authors submitted it before their usual testing was finished and say a patch before activation is more likely than usual. Any patch would be published with its reasons.';

const EXPLAINERS = new Map([
    ['PsViennaAZVMmEM7Fm8VfaY6fyRkyLiN7Cv96jM2yJywf24zK1N', {
        answer: 'Adds post-quantum protection for accounts and leaves the way Tezos votes unchanged.',
        points: [...VIENNA_CORE,
            ['Difference from Vienna B', 'Only the voting rules. With A, later upgrades still go through all five stages, about 10 weeks.'],
            ['What people question', VIENNA_CAUTION]]
    }],
    ['PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc', {
        answer: 'The same account protection as Vienna A, plus a shorter vote for every later upgrade.',
        points: [...VIENNA_CORE,
            ['Difference from Vienna A', 'Later upgrades would skip the Exploration vote and the Cooldown, taking about 6 weeks instead of 10. This vote itself still uses all five stages.'],
            ['What people question', `Supporters say the skipped stages repeat work already done. Critics say one vote fewer leaves less time to catch a problem. ${VIENNA_CAUTION}`]]
    }]
].map(([hash, explainer]) => [hash, { ...explainer, sources: [VIENNA_POST, VIENNA_CHANGELOG, VIENNA_THREAD], checked: '2026-12-27' }]));

/** The drafts behind these proposals first, then every proposal in the order given. */
export function explainersFor(proposals) {
    const hashes = new Set(proposals.map(({ hash }) => hash));
    return [
        ...STANDARD_DRAFTS.filter(({ carriedBy }) => carriedBy.some((hash) => hashes.has(hash))),
        ...proposals.map(({ hash, name }) => ({ id: hash, name, status: 'On-chain proposal', ...EXPLAINERS.get(hash) }))
    ];
}
