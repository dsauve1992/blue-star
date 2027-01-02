import { useParams } from "react-router";
import {
  Alert,
  AlertDescription,
  LoadingSpinner,
  PageContainer,
} from "src/global/design-system";
import { ClustersBackLink } from "../components/ClustersBackLink";
import { ClusterWorkspace } from "../components/ClusterWorkspace";
import { useCluster } from "../hooks/use-cluster";

export function ClusterDetail() {
  const { id = "" } = useParams<{ id: string }>();
  const cluster = useCluster(id);

  if (cluster.data) {
    return (
      <PageContainer fullWidth noPadding>
        <ClusterWorkspace cluster={cluster.data} />
      </PageContainer>
    );
  }

  return (
    <PageContainer fullWidth className="space-y-6">
      <ClustersBackLink />
      {cluster.isLoading && (
        <div className="flex justify-center py-8">
          <LoadingSpinner />
        </div>
      )}
      {cluster.error && (
        <Alert variant="danger">
          <AlertDescription>
            Couldn't load cluster: {cluster.error.message}
          </AlertDescription>
        </Alert>
      )}
    </PageContainer>
  );
}
