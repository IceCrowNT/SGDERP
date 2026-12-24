"use client";

import type { ContractDetailData } from "@/lib/contract";
import { ContractDraftDialog } from "./ContractDraftDialog";

type Props = { contract: ContractDetailData; fileId: number; autoOpen?: boolean; onOpen?: () => void };

export function ContractAi({ contract, fileId, autoOpen, onOpen }: Props) {
  const { id, revision, title, number, type, partner, taxCode, amount, currency, signedOn, validFrom, validTo } = contract;
  return <ContractDraftDialog
    key={fileId}
    isAppendix={contract.isAppendix}
    parent={contract.appendixParent}
    source={{ fileId, autoOpen, onOpen }}
    initialApprovalRoute={contract.approvalRoute}
    draft={{ id, revision, title, number, type, partner, taxCode, amount, currency, signedOn, validFrom, validTo }}
    backHref={contract.backHref} />;
}
