import { router, useCanGoBack, usePathname, useSegments } from "expo-router";
import { buildAnimePath } from "@/lib/anime";

const GROUPS = ["(home)", "(search)", "(diary)", "(you)"] as const;

/** Every tab has these screens, so each link names its tab. Otherwise the user can change tab. */
function useTabGroup() {
  const segments: readonly string[] = useSegments();
  return GROUPS.find((group) => segments.includes(group)) ?? "(home)";
}

export function useIsSeries(): boolean {
  const segments: readonly string[] = useSegments();
  return segments.includes("anime");
}

/** A way out of a page with nothing to show: back, or to Home when there is no page to go back to. */
export function useGoBackOrHome(): { label: string; run: () => void } {
  const back = useCanGoBack();
  return {
    label: back ? "Go back" : "Go to Home",
    run: () => {
      if (back) router.back();
      else router.replace("/");
    },
  };
}

let lastOpen = { slug: "", at: 0 };

/** Opens a series in the current tab, also from the player. A second quick tap does nothing. */
export function useOpenSeries(): (slug: string) => void {
  const group = useTabGroup();
  const pathname = usePathname();
  return (slug) => {
    const now = Date.now();
    if (pathname === buildAnimePath(slug)) return;
    if (lastOpen.slug === slug && now - lastOpen.at < 600) return;
    lastOpen = { slug, at: now };
    router.push({ pathname: `/(tabs)/${group}/anime/[slug]`, params: { slug } });
  };
}

/** Opens a rail or a genre in the current tab. */
export function useOpenList(): (category: string) => void {
  const group = useTabGroup();
  return (category) =>
    router.push({ pathname: `/(tabs)/${group}/list/[category]`, params: { category } });
}
