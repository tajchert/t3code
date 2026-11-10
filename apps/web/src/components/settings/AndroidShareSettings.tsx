import type { DesktopAndroidDevice, DesktopAndroidShare } from "@t3tools/contracts";
import { msg, useGT, useMessages } from "gt-react";
import { useEffect } from "react";

import {
  androidShareBridge,
  retainAndroidShareWatching,
  setAndroidShareEnabled,
  useAndroidShareState,
  useDesiredAndroidShares,
} from "../../state/androidShare";
import { m, type MessageResolver } from "../../i18n/messages";
import { androidShareKey } from "../../state/androidShare.logic";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { useSettingsScope } from "./SettingsScopeContext";
import { SettingsRow, SettingsSection } from "./settingsLayout";

interface ShareLine {
  readonly text: string;
  readonly tone: "muted" | "error" | "pending";
}

function describeShare(
  input: {
    readonly device: DesktopAndroidDevice | undefined;
    readonly share: DesktopAndroidShare | undefined;
    readonly wanted: boolean;
    readonly environmentLabel: string;
  },
  resolve: MessageResolver = m,
): ShareLine {
  const { device, share, wanted, environmentLabel } = input;
  switch (share?.status) {
    case "connecting":
      return { text: resolve(msg("Connecting…")), tone: "pending" };
    case "waiting-for-phone":
      return { text: resolve(msg("Unlock the phone and allow USB debugging.")), tone: "error" };
    case "shared":
      return { text: resolve(msg`Shared with ${{ environmentLabel }}`), tone: "muted" };
    case "interrupted":
      return {
        text: resolve(
          msg`Interrupted. Sharing resumes when the phone and ${{ environmentLabel }} are both back.`,
        ),
        tone: "error",
      };
    case "remote-adb-missing":
      return {
        text: resolve(
          msg`${{ environmentLabel }} has no adb. Install Android platform-tools on its machine.`,
        ),
        tone: "error",
      };
    case "failed":
      return { text: share.detail ?? resolve(msg("Sharing failed.")), tone: "error" };
    case undefined:
      break;
  }
  if (device === undefined) {
    return {
      text: resolve(msg("Phone not connected. Sharing resumes when it is plugged in.")),
      tone: "error",
    };
  }
  if (device.state === "unauthorized") {
    return { text: resolve(msg("Allow USB debugging on the phone to share it.")), tone: "error" };
  }
  if (device.state !== "device") {
    return {
      text: resolve(msg`Not ready (${{ state: device.state }}). Reconnect the cable.`),
      tone: "error",
    };
  }
  return wanted
    ? { text: resolve(msg("Starting…")), tone: "pending" }
    : { text: resolve(msg({ context: "share state" })`Not shared`), tone: "muted" };
}

/**
 * Phones plugged into this computer, offered to the selected environment. Only the desktop app can
 * see them, and the desktop's own environment already does.
 */
export function AndroidShareSettings() {
  const { environment } = useSettingsScope();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  if (
    androidShareBridge() === null ||
    environment === null ||
    environment.environmentId === primaryEnvironmentId
  ) {
    return null;
  }
  return (
    <AndroidShareList
      environmentId={environment.environmentId}
      environmentLabel={environment.label}
    />
  );
}

function AndroidShareList(props: { environmentId: string; environmentLabel: string }) {
  const { environmentId, environmentLabel } = props;
  const state = useAndroidShareState();
  const desired = useDesiredAndroidShares();
  const gt = useGT();
  const resolve = useMessages();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the desktop only polls adb while something watches
  useEffect(() => retainAndroidShareWatching(), []);

  const wanted = new Set(
    desired.filter((entry) => entry.environmentId === environmentId).map((entry) => entry.serial),
  );
  const shares = new Map(
    (state?.shares ?? [])
      .filter((share) => share.environmentId === environmentId)
      .map((share) => [share.serial, share]),
  );
  const devices = new Map((state?.devices ?? []).map((device) => [device.serial, device]));
  // A phone that was unplugged stays listed while it is switched on, so it can be switched off.
  const serials = [...new Set([...devices.keys(), ...wanted])];

  return (
    <SettingsSection id="android-share" title={gt`This computer's devices`}>
      {state === null ? (
        <SettingsRow
          title={gt`Android phones`}
          description={gt`Looking for phones plugged into this computer…`}
          control={<Spinner size="xs" />}
        />
      ) : !state.adbAvailable ? (
        <SettingsRow
          title={gt`Android platform-tools not found`}
          description={gt`Install Android platform-tools on this computer to share a phone, for example with brew install --cask android-platform-tools.`}
        />
      ) : serials.length === 0 ? (
        <SettingsRow
          title={gt`No phones connected`}
          description={gt`Plug in an Android phone with USB debugging turned on to share it with ${{ environmentLabel }}.`}
        />
      ) : (
        serials.map((serial) => {
          const device = devices.get(serial);
          const share = shares.get(serial);
          const isWanted = wanted.has(serial);
          const line = describeShare(
            { device, share, wanted: isWanted, environmentLabel },
            resolve,
          );
          const ready = device?.state === "device";
          const name = device?.name ?? serial;
          return (
            <SettingsRow
              key={androidShareKey({ environmentId, serial })}
              title={name}
              description={
                <span
                  role="status"
                  className={line.tone === "error" ? "text-destructive" : undefined}
                >
                  {line.text}
                </span>
              }
              control={
                <>
                  {line.tone === "pending" ? <Spinner size="xs" /> : null}
                  <Switch
                    checked={isWanted}
                    disabled={!ready && !isWanted}
                    aria-label={gt`Share ${{ name }} with ${{ environmentLabel }}`}
                    onCheckedChange={(checked) =>
                      setAndroidShareEnabled({ environmentId, serial }, checked)
                    }
                  />
                </>
              }
            />
          );
        })
      )}
    </SettingsSection>
  );
}
