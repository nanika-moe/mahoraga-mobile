import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";

const baseURL = (process.env.EXPO_PUBLIC_API_URL ?? "https://mahoraga.nanika.moe").replace(
  /\/+$/,
  "",
);

export const auth = createAuthClient({
  baseURL,
  basePath: "/api/auth",
  plugins: [
    expoClient({ scheme: "mahoraga", storagePrefix: "mahoraga", storage: SecureStore }),
  ],
});

export function authCookie(): Promise<string> {
  return auth.getCookie();
}

/** Opens Google in the system browser. Throws with a plain message when it fails. */
export async function signInWithGoogle(): Promise<void> {
  const { error } = await auth.signIn.social({ provider: "google", callbackURL: "/" });
  if (error) throw new Error(error.message ?? "Could not sign in");
}

export async function signOut(): Promise<void> {
  await auth.signOut();
}
