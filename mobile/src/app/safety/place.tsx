import { useRouter } from 'expo-router';
import { PlacePicker } from '@/components/PlacePicker';

export default function PlaceScreen() {
  const router = useRouter();
  return <PlacePicker onChosen={() => router.replace('/safety')} />;
}
