import { useLocalSearchParams } from "expo-router";
import { SeriesScreen } from "@/screens/SeriesScreen";

export default function SeriesRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <SeriesScreen key={slug} slug={slug} />;
}
