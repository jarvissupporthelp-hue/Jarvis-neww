"use client";
import {UiText} from "@/app/components/interface-language";


import Link from "next/link";
import { useEffect, useState } from "react";
import { arena, arenaRanked, type Locale } from "@/lib/locales";
import { arenaGames } from "@/modules/arena/catalog";
import { arenaProgress } from "@/modules/arena/progression";
import { readArenaSnapshot, type ArenaSnapshot } from "@/modules/arena/ranked-payload";
import { arenaErrorCode, arenaRequest } from "@/modules/arena/ranked-client";
import styles from "../arena.module.css";

type Board = { key: string; snapshot?: ArenaSnapshot; error?: string };

export function ArenaStandings({ locale }: { locale: Locale }) {
  const copy = arenaRanked[locale];
  const [period, setPeriod] = useState("all");
  const [game, setGame] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [board, setBoard] = useState<Board>();
  const key = `${period}:${game}:${refresh}`;
  const current = board?.key === key ? board : undefined;

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ period });
    if (game) query.set("game", game);
    void arenaRequest(`/api/arena?${query}`, readArenaSnapshot, undefined, controller.signal).then(
      (snapshot) => { if (!controller.signal.aborted) setBoard({ key, snapshot }); },
      (error) => { if (!controller.signal.aborted) setBoard({ key, error: arenaErrorCode(error) }); },
    );
    return () => controller.abort();
  }, [period, game, key]);

  const snapshot = current?.snapshot;
  const progress = snapshot ? arenaProgress(snapshot.totalXp) : undefined;
  const failure = Object.entries(copy.errors).find(([code]) => code === current?.error)?.[1] ?? copy.errors.unavailable;

  return <>
    <div className={styles.gameControls}>
      <label><UiText value={copy.season}/> <select value={period} onChange={(event) => setPeriod(event.target.value)}>
        <option value="all"><UiText value={copy.allTime}/></option>
        <option value="week"><UiText value={copy.week}/></option>
      </select></label>
      <label><UiText value={copy.game}/> <select value={game} onChange={(event) => setGame(event.target.value)}>
        <option value=""><UiText value={copy.allGames}/></option>
        {arenaGames.map(({ id }) => <option value={id} key={id}>{arena[locale].games[id][0]}</option>)}
      </select></label>
      <button type="button" onClick={() => setRefresh((value) => value + 1)}><UiText value={copy.refresh}/></button>
    </div>
    {!current && <p role="status"><UiText value={copy.waiting}/></p>}
    {current?.error && <p role="status">
      {current.error === "signin" ? <Link href={`/account?lang=${locale}`}>{failure}</Link> : failure}
    </p>}
    {snapshot && <>
      {snapshot.canPlayRanked && progress && <dl className={styles.result}>
        <div><dt><UiText value={copy.total}/></dt><dd>{snapshot.totalXp.toLocaleString(locale)}</dd></div>
        <div><dt><UiText value={copy.level}/></dt><dd>{progress.level}</dd></div>
        <div><dt><UiText value={copy.league}/></dt><dd>{copy.levelNames[progress.league]}</dd></div>
      </dl>}
      {snapshot.leaders.length === 0 ? <p className={styles.status}><UiText value={copy.empty}/></p> :
        <table className={styles.rankings} aria-label={copy.leaderboard}>
          <thead><tr><th scope="col"><UiText value={copy.rank}/></th><th scope="col"><UiText value={copy.player}/></th><th scope="col">XP</th></tr></thead>
          <tbody>{snapshot.leaders.map((player) => <tr key={player.alias} data-mine={player.mine}>
            <td>{player.rank}</td><td>{player.alias}{player.mine && ` (${copy.you})`}</td><td>{player.xp.toLocaleString(locale)}</td>
          </tr>)}</tbody>
        </table>}
    </>}
  </>;
}
