import { OperationsReviewCaseClient } from "../../../../components/operations-review-clients";

export default async function ListingReviewCasePage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  return <OperationsReviewCaseClient caseId={caseId} />;
}
