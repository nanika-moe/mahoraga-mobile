import Animated, { Keyframe, LayoutAnimationConfig } from "react-native-reanimated";
import { Press, type PressProps } from "@/ui/Press";
import { Icon, type IconName } from "./icons";

/** A button on the video. A ripple looks wrong over a picture. */
export function Tap(props: PressProps) {
  return <Press ripple={false} scale={0.92} {...props} />;
}

const APPEAR = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.6 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
}).duration(160);

/** An icon that grows into place when it changes, for example from play to pause. */
export function SwapIcon({ name, size }: { name: IconName; size?: number }) {
  return (
    <LayoutAnimationConfig skipEntering>
      <Animated.View key={name} entering={APPEAR}>
        <Icon name={name} size={size} />
      </Animated.View>
    </LayoutAnimationConfig>
  );
}
