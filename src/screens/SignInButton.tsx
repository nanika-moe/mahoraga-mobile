import { useState } from "react";
import { signInWithGoogle } from "@/lib/auth";
import { GoogleLogo } from "@/ui/icons";
import { Button } from "@/ui/Press";
import { useActions } from "./actions-context";

export function SignInButton() {
  const { toast } = useActions();
  const [busy, setBusy] = useState(false);
  const signIn = () => {
    setBusy(true);
    signInWithGoogle().then(
      () => setBusy(false),
      () => {
        setBusy(false);
        toast("Could not sign in. Try again.");
      },
    );
  };
  return (
    <Button
      left={<GoogleLogo />}
      label={busy ? "Signing in…" : "Sign in with Google"}
      busy={busy}
      testID="sign-in"
      onPress={signIn}
    />
  );
}
