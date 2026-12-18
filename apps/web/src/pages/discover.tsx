import { Navigate, useSearchParams } from 'react-router-dom';
import { Discovery } from '../components/discovery';
export function Discover() {
  const [params] = useSearchParams();
  // Links to a filtered catalog used to open here.
  return params.size ? (
    <Navigate to={`/explore?${params}`} replace />
  ) : (
    <Discovery />
  );
}
