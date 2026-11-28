"use client";

import { useId, useState } from "react";
import { CopyButton, Done, Label, Problem, TabTitle, field, rating } from "@/components/arena/parts";
import { InfoTip } from "@/components/shell/RouteDrawer";
import { Button } from "@/components/ui/Button";
import { MIN_RATED } from "@/lib/arena/calls";
import { MIN_PUZZLES_RANKED, type LadderRow } from "@/lib/arena/ladder";
import { profileProblem } from "@/lib/arena/profile";
import type { ArenaResponse, LadderView } from "@/lib/arena/types";
import type { ArenaFeed } from "@/lib/arena/useArena";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   The ladders — the puzzle's rating and calls' calibration, for everyone who
   is public and within each group — and the handle and groups that decide
   who appears where. Judgment only: no ladder ranks profit, size, leverage
   or how often someone trades.

   Who sees what is said where it is decided: beside the handle and its
   public switch. A person is shown by handle only, never by wallet.
--------------------------------------------------------------------------- */

function LadderList({ rows, kind, empty }: { rows: LadderRow[]; kind: "puzzle" | "calls"; empty: string }) {
  const t = useT();
  if (rows.length === 0) return <p className="type-body-sm text-text-secondary">{empty}</p>;
  return (
    <ol className="flex flex-col divide-y divide-border-subtle overflow-hidden rounded-card border border-border-subtle">
      {rows.map((row) => (
        <li key={row.handle} className={cn("grid grid-cols-[2rem_minmax(0,1fr)_auto_auto] items-baseline gap-3 px-3 py-2", row.me && "bg-surface-hover")}>
          <span className="type-data-sm text-text-muted">{row.rank}</span>
          <span className="type-data-sm min-w-0 truncate text-text-primary">
            @{row.handle}
            {row.me && <span className="type-label text-text-muted"> · {t("you")}</span>}
          </span>
          <span className="type-label text-text-muted">
            {row.sample} {kind === "puzzle" ? (row.sample === 1 ? t("puzzle") : t("puzzles")) : row.sample === 1 ? t("call") : t("calls")}
          </span>
          <span className="type-data-sm text-right text-text-primary">{kind === "puzzle" ? rating(row.value) : row.value.toFixed(3)}</span>
        </li>
      ))}
    </ol>
  );
}

function LadderSection({ title, rule, children }: { title: string; rule: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 py-3 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <h3 className="type-eyebrow text-accent">{title}</h3>
        <p className="type-body-sm text-text-primary">{rule}</p>
      </div>
      {children}
    </section>
  );
}

function Ladders({ data }: { data: ArenaResponse }) {
  const t = useT();
  const [scope, setScope] = useState("everyone");
  const ladder: LadderView | undefined = data.ladders.find((entry) => entry.scope === scope) ?? data.ladders[0];
  const info = (
    <InfoTip
      text={t(
        "Ranked on judgment only. The puzzle ladder is the daily puzzle's rating, highest first. The calls ladder is the Brier score of settled calls, lowest first: 0 is perfect, always saying 50% scores 0.25.",
      )}
    />
  );
  if (ladder === undefined) {
    return (
      <div className="flex flex-col gap-3">
        <TabTitle title={t("Ladder")} right={info} />
        <p className="type-body-sm text-text-secondary">{t("The ladder is not available right now.")}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <TabTitle title={t("Ladder")} right={info} />
      {data.ladders.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Whose ladder")}>
          {data.ladders.map((entry) => (
            <Button key={entry.scope} size="sm" variant={entry.scope === ladder.scope ? "accent" : "quiet"} aria-pressed={entry.scope === ladder.scope} onClick={() => setScope(entry.scope)}>
              {entry.scope === "everyone" ? t("Everyone") : entry.name}
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-col divide-y divide-border-subtle">
        <LadderSection title={t("Puzzle rating")} rule={t("Qualify after {count} puzzles.", { count: MIN_PUZZLES_RANKED })}>
          <LadderList rows={ladder.puzzle} kind="puzzle" empty={t("Nobody ranks here yet.")} />
        </LadderSection>
        <LadderSection title={t("Call calibration")} rule={t("Qualify after {count} settled calls.", { count: MIN_RATED })}>
          <LadderList rows={ladder.calls} kind="calls" empty={t("Nobody ranks here yet.")} />
        </LadderSection>
      </div>
      {ladder.scope === "everyone" && !data.profile.public && (
        <p className="type-label text-text-muted">{t("You appear here once your profile is public. Your groups see you either way, by handle.")}</p>
      )}
    </div>
  );
}

export function ProfileAndGroups({ data, feed }: { data: ArenaResponse; feed: ArenaFeed }) {
  const t = useT();
  const id = useId();
  const [handle, setHandle] = useState(data.profile.handle ?? "");
  const [isPublic, setPublic] = useState(data.profile.public);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [profileProblemText, setProfileProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const run = (url: string, body: Record<string, unknown>, done?: () => void) =>
    void feed.write(url, "POST", body).then((result) => {
      setProblem(result.error);
      if (result.error === null) done?.();
    });

  const saveProfile = () => {
    if (busy) return;
    setSaved(null);
    /* The same rule as the League's handle and the server, in the reader's words. */
    const local = profileProblem({ handle, public: isPublic }, t);
    if (local !== null) return setProfileProblem(local);
    setBusy(true);
    setProfileProblem(null);
    void feed
      .write("/api/arena/profile", "POST", { handle, public: isPublic })
      .then((result) => {
        setProfileProblem(result.error);
        if (result.error === null) setSaved(t("Profile saved."));
      })
      .finally(() => setBusy(false));
  };

  const seen: [string, string][] = [
    [t("Your groups"), t("Your handle, puzzle rating, settled-call count and Brier score.")],
    [t("Everyone"), isPublic ? t("The same, on the Everyone ladder, and the calls you make public.") : t("Nothing while your profile is private.")],
    [t("A call's details"), t("Only where you share it — with everyone, or with one group.")],
    [t("Your wallet"), t("Never shown to anyone.")],
  ];

  return (
    <>
      <section aria-labelledby={`${id}-profile`} className="flex flex-col gap-3 border-t border-border-subtle pt-4">
        <h2 id={`${id}-profile`} className="type-h1 text-text-primary">
          {t("Your Arena profile")}
        </h2>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            saveProfile();
          }}
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-handle`}>{t("Handle")}</Label>
            <input
              id={`${id}-handle`}
              className={cn(field, profileProblemText !== null && "border-negative/60")}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={handle}
              aria-invalid={profileProblemText !== null ? true : undefined}
              aria-describedby={`${id}-seen${profileProblemText !== null ? ` ${id}-handle-problem` : ""}`}
              onChange={(event) => setHandle(event.target.value)}
              placeholder={t("3–20 letters, numbers or _")}
            />
          </div>
          <label className="type-body-sm flex items-start gap-3 text-text-primary">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" checked={isPublic} onChange={(event) => setPublic(event.target.checked)} />
            {t("Public — show me on the Everyone ladder, and my public calls to everyone, under this handle")}
          </label>
          <dl id={`${id}-seen`} className="flex flex-col gap-1.5 rounded-card border border-border-subtle bg-surface-base p-3">
            {seen.map(([who, what]) => (
              <div key={who} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-3 @max-[22rem]:grid-cols-1">
                <dt className="type-label text-text-secondary">{who}</dt>
                <dd className="type-label text-text-primary">{what}</dd>
              </div>
            ))}
          </dl>
          {profileProblemText !== null && (
            <p id={`${id}-handle-problem`} role="alert" className="type-label text-negative">
              {profileProblemText}
            </p>
          )}
          <div>
            <Button type="submit" variant="quiet" disabled={busy}>
              {busy ? t("Saving") : t("Save profile")}
            </Button>
          </div>
          <Done text={saved} />
        </form>
      </section>

      <section aria-labelledby={`${id}-groups`} className="flex flex-col gap-3 border-t border-border-subtle pt-4">
        <h2 id={`${id}-groups`} className="type-h1 text-text-primary">
          {t("Groups")}
        </h2>
        <form
          className="flex items-end gap-2 @max-[22rem]:flex-col @max-[22rem]:items-stretch"
          onSubmit={(event) => {
            event.preventDefault();
            run("/api/arena/groups", { action: "create", name }, () => setName(""));
          }}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Label htmlFor={`${id}-group-name`}>{t("New group")}</Label>
            <input id={`${id}-group-name`} className={field} value={name} onChange={(event) => setName(event.target.value)} placeholder={t("Group name")} />
          </div>
          <Button type="submit" variant="quiet">
            {t("Create")}
          </Button>
        </form>
        <form
          className="flex items-end gap-2 @max-[22rem]:flex-col @max-[22rem]:items-stretch"
          onSubmit={(event) => {
            event.preventDefault();
            run("/api/arena/groups", { action: "join", code }, () => setCode(""));
          }}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Label htmlFor={`${id}-group-code`}>{t("Join with a code")}</Label>
            <input id={`${id}-group-code`} className={field} autoCapitalize="characters" value={code} onChange={(event) => setCode(event.target.value)} placeholder={t("8 letters")} />
          </div>
          <Button type="submit" variant="quiet">
            {t("Join")}
          </Button>
        </form>
        {data.groups.length === 0 ? (
          <p className="type-body-sm text-text-secondary">{t("No groups yet. Create one and send its code to friends.")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-subtle">
            {data.groups.map((group) => (
              <li key={group.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="type-data-sm text-text-primary">
                  {group.name} <span className="type-label text-text-muted">· {group.members} {group.members === 1 ? t("member") : t("members")}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="type-mono-addr text-text-secondary">{group.inviteCode}</span>
                  <CopyButton text={group.inviteCode} label={t("Copy the invite code for {name}", { name: group.name })} />
                </span>
              </li>
            ))}
          </ul>
        )}
        <Problem text={problem} />
      </section>
    </>
  );
}

export function LadderTab({ data, feed }: { data: ArenaResponse; feed: ArenaFeed }) {
  return (
    <div className="@container flex flex-col gap-4">
      <Ladders data={data} />
      <ProfileAndGroups data={data} feed={feed} />
    </div>
  );
}
