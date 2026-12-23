import { useLocalSearchParams } from "expo-router";
import { ListScreen } from "@/screens/ListScreen";

export default function ListRoute() {
  const { category } = useLocalSearchParams<{ category: string }>();
  return <ListScreen key={category} category={category} />;
}
