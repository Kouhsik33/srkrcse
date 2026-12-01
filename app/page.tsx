import { Exhibition } from '@/components/Exhibition';
import { getPhotos } from '@/lib/photos';

export default function Page() {
  const { group, individual } = getPhotos();
  return <Exhibition group={group} individual={individual} />;
}
