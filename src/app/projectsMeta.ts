import { Hex } from "viem";

export type ProjectMeta = {
  name: string;
  order: number;
  description: string;
  logoSrc: string;
  active: boolean;
  link: string;
  /**
   * Set on a project's old address while it moves to a new one: the new
   * address, which has its own entry. Both stay `active` until the on-chain
   * swap applies, so the UI renders whichever the contract lists; UI that
   * renders before that list is known uses the new address. Once the swap
   * has applied, set this entry to `active: false` and remove `replacedBy`.
   */
  replacedBy?: Hex;
};

export const projectsMeta: {
  [key: Hex]: ProjectMeta;
} = {
  "0x7E1367998e1fe8Fab8f0bbF41e97cD6E0C891B64": {
    name: "Labour DAO",
    order: 1,
    description:
      "A DAO supporting workers who want to organize in web3 and out.",
    logoSrc: "project/labor_dao.png",
    active: false,
    link: "https://breadchain.notion.site/Labor-DAO-cbb5a4c374494cada57ad6b1aff21323",
  },
  "0x5405e2D4D12AAdB57579E780458c9a1151b560F1": {
    name: "Symbiota",
    order: 1,
    description:
      "Event-focused organisations devoted to new forms of culture and enquiry.",
    logoSrc: "project/symbiota.png",
    active: true,
    link: "https://gap.karmahq.xyz/project/symbiota",
  },
  "0x5c22B3F03b3d8FFf56C9B2e90151512Cb3F3dE0F": {
    name: "Crypto Commons Association",
    order: 2,
    description:
      "Creating research and events on decentralized tech and the commons.",
    logoSrc: "project/cca.png",
    active: false,
    link: "https://www.karmahq.xyz/project/crypto-commons-association-1",
  },
  // La Caisse (formerly Citizen Wallet). The swap to 0x7de0…27Df is queued on
  // the YieldDistributor and applies at the next distributeYield().
  // TODO: once it has applied, set `active: false` and remove `replacedBy`.
  "0xA232F16aB37C9a646f91Ba901E92Ed1Ba4B7b544": {
    name: "La Caisse",
    order: 3,
    description: "Open source tool stack to support Web3 community currencies.",
    logoSrc: "project/la_caisse.png",
    active: true,
    link: "https://www.karmahq.xyz/project/citizen-wallet-2",
    replacedBy: "0x7de041Fa35ab466e6E725dad60b960f654E727Df",
  },
  "0x7de041Fa35ab466e6E725dad60b960f654E727Df": {
    name: "La Caisse",
    order: 3,
    description: "Open source tool stack to support Web3 community currencies.",
    logoSrc: "project/la_caisse.png",
    active: true,
    link: "https://www.karmahq.xyz/project/citizen-wallet-2",
  },
  "0x918dEf5d593F46735f74F9E2B280Fe51AF3A99ad": {
    name: "Bread Coop Core",
    order: 6,
    description:
      "The core team developing the tech and design used by Bread Coop.",
    logoSrc: "project/core.svg",
    active: true,
    link: "https://gap.karmahq.xyz/project/bread-cooperative",
  },
  "0x6A148b997e6651237F2fCfc9E30330a6480519f0": {
    name: "Solidarity Fund Treasury",
    order: 7,
    description:
      "A co-owned treasury in the Solidarity Fund used for grants and sponsorships.",
    logoSrc: "project/treasury.svg",
    active: true,
    link: "https://docs.bread.coop/solidarity-primitives/crowdstaking/member-projects/shared-treasury",
  },
  "0x68060388C7D97B4bF779a2Ead46c86e5588F073f": {
    name: "ReFi DAO",
    order: 5,
    description: "Global network driving the Regenerative Finance movement.",
    logoSrc: "project/refi_dao.png",
    active: false,
    link: "https://docs.bread.coop/solidarity-primitives/crowdstaking/member-projects/refi-dao",
  },
  "0xFCb81c1B0e0D4FEa01e5A0fbf0aebb91e78A67E1": {
    name: "Regen Coordination",
    order: 4,
    description: "Global network driving the Regenerative Finance movement.",
    logoSrc: "project/regen.png",
    active: true,
    link: "https://www.karmahq.xyz/project/regen-coordination",
  },
  "0x1Bd2212C9aA332d22D61a0Be6bCc55b2A1de6C63": {
    name: "Gardens",
    order: 5,
    description: "Next generation community governance.",
    logoSrc: "project/gardens.png",
    active: true,
    link: "https://gap.karmahq.xyz/project/gardens-",
  },
  "0xB3dA7e85Be62460C867e059D42C434E2A53F5498": {
    name: "Traditional Dream Factory",
    order: 4,
    description: "Web3-enabled regenerative ecovillage in Portugal for collective living.",
    logoSrc: "project/traditional_dream_factory.png",
    active: true,
    link: "https://www.karmahq.xyz/project/traditional-dream-factory-1/about",
  },
};

/**
 * Active project addresses for placeholder/loading UI that renders before the
 * on-chain project list is available, sorted by `order`. A project moving to
 * a new address is listed once, under the new address: entries with
 * `replacedBy` are skipped.
 */
export function placeholderProjectAddresses(): Hex[] {
  return (Object.keys(projectsMeta) as Hex[])
    .filter(
      (address) =>
        projectsMeta[address].active && !projectsMeta[address].replacedBy
    )
    .toSorted((a, b) => projectsMeta[a].order - projectsMeta[b].order);
}

/**
 * Returns metadata for a project address, falling back to a safe placeholder
 * when the address has no entry in `projectsMeta`.
 *
 * Historical voting cycles can include former member projects that are no
 * longer in `projectsMeta` (e.g. a project that was added and later removed
 * from the YieldDistributor). Consumers that render distribution history
 * (e.g. VotingHistory) must not assume every address is mapped — reading
 * `.name`/`.logoSrc` off an undefined lookup crashes the view. Use this helper
 * instead of indexing `projectsMeta` directly when the address may be historical.
 */
export function getProjectMeta(address: Hex): ProjectMeta {
  const meta = projectsMeta[address];
  if (meta) return meta;

  return {
    name: `${address.slice(0, 6)}…${address.slice(-4)}`,
    order: Number.MAX_SAFE_INTEGER,
    description: "Former member project.",
    logoSrc: "",
    active: false,
    link: `https://gnosisscan.io/address/${address}`,
  };
}
