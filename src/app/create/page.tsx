import { Suspense } from 'react';
import { CreateRoom } from './CreateRoom';

export const metadata = { title: 'Build your map · Chungle' };

export default function CreatePage() {
  return (
    <Suspense>
      <CreateRoom />
    </Suspense>
  );
}
