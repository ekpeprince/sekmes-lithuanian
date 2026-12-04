'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Trophy, Sparkles, ChevronRight, Clock, Award, ArrowUp, ArrowDown, Users } from 'lucide-react';
import { useGame } from '@/context/GameContext';
import { useAuth } from '@/contexts/AuthContext';
import { LEAGUE_TIERS, LeagueTier, getLeagueTimeRemaining, Competitor } from '@/lib/league';
import { syncUserToLeaderboard, fetchRealLeaderboardMembers } from '@/lib/leagueSync';

export const AmberLeagueCard: React.FC = () => {
  const { progress } = useGame();
  const { user } = useAuth();
  const [showRewardsModal, setShowRewardsModal] = useState(false);
  const [realMembers, setRealMembers] = useState<Competitor[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const currentTier: LeagueTier = progress.leagueTier || 'Geležis';
  const tierConfig = LEAGUE_TIERS[currentTier] || LEAGUE_TIERS.Geležis;

  const [timeInfo, setTimeInfo] = useState(() => getLeagueTimeRemaining());

  // Update countdown periodically
  useEffect(() => {
    const interval = setInterval(() => {
      setTimeInfo(getLeagueTimeRemaining());
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Sync user progress to Firestore in the background (non-blocking)
  useEffect(() => {
    if (!user?.uid) return;
    void syncUserToLeaderboard(
      user.uid,
      {
        displayName: user.displayName,
        photoURL: user.photoURL,
      },
      currentTier,
      progress.xp,
      progress.streak
    );
  }, [user, currentTier, progress.xp, progress.streak]);

  // Fetch real leaderboard members from Firestore
  useEffect(() => {
    let isMounted = true;
    fetchRealLeaderboardMembers(currentTier)
      .then((members) => {
        if (isMounted) {
          setRealMembers(members);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [currentTier]);

  const userName = user?.displayName?.trim() || 'Learner';
  const leaderboard: Competitor[] = useMemo(() => {
    const list: Competitor[] = realMembers.map((m) => {
      const isMe = Boolean(user?.uid && (m.uid === user.uid || m.id === user.uid));
      return {
        ...m,
        isUser: isMe,
        isCurrentUser: isMe,
        xp: isMe ? Math.max(m.xp, progress.xp) : m.xp,
        streak: isMe ? Math.max(m.streak, progress.streak) : m.streak,
      };
    });

    if (user?.uid && !list.some((m) => m.isCurrentUser)) {
      list.push({
        id: user.uid,
        uid: user.uid,
        name: userName,
        avatarColor: 'from-emerald-600 to-teal-700',
        initials:
          userName
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w[0])
            .join('')
            .toUpperCase() || 'L',
        photoURL: user.photoURL || undefined,
        streak: Math.max(0, progress.streak || 0),
        xp: Math.max(0, progress.xp || 0),
        league: currentTier,
        isUser: true,
        isCurrentUser: true,
        rank: 0,
      });
    }

    list.sort((a, b) => b.xp - a.xp);
    return list.slice(0, 50).map((c, idx) => ({ ...c, rank: idx + 1 }));
  }, [realMembers, user, userName, progress.xp, progress.streak, currentTier]);

  const userComp = leaderboard.find((l) => l.isCurrentUser);
  const userRank = userComp ? userComp.rank : null;
  const totalLearners = leaderboard.length;
  const isPromoting = currentTier !== 'Deimantas' && userRank !== null && userRank <= 3;
  const isDemoting =
    currentTier !== 'Geležis' && totalLearners >= 10 && userRank !== null && userRank > totalLearners - 5;

  return (
    <>
      <div className="rounded-3xl bg-white border-2 border-slate-200 p-5 shadow-xs">
        {/* League Tier Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
              <Trophy className="h-4 w-4" />
            </span>
            <span className="text-xs font-black uppercase tracking-wider text-slate-800 truncate">
              {tierConfig.name} • {tierConfig.englishName}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full shrink-0">
            <Clock className="h-3 w-3 text-amber-600" />
            <span>Sav. {timeInfo.weekNumber} • {timeInfo.formatted}</span>
          </div>
        </div>

        {/* Tier Banner */}
        <div
          className={`rounded-2xl bg-gradient-to-r ${tierConfig.bgGradient} p-3.5 text-white shadow-sm flex items-center justify-between gap-2.5 mb-4`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="text-2xl sm:text-3xl drop-shadow-sm shrink-0">{tierConfig.icon}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h4 className="text-base sm:text-lg font-black tracking-tight truncate">{tierConfig.name}</h4>
                {currentTier === 'Gintaras' && <Sparkles className="w-3.5 h-3.5 text-yellow-200 shrink-0" />}
              </div>
              <span className="text-[10px] font-bold text-amber-100 block truncate">
                {tierConfig.englishName}
              </span>
              <p className="text-[11px] text-white/90 font-medium mt-0.5 truncate">
                {userRank === null ? (
                  <span>{totalLearners > 0 ? `${totalLearners} learners competing` : 'Be the first to compete'}</span>
                ) : currentTier === 'Deimantas' && userRank <= 3 ? (
                  <span className="text-amber-200 font-bold flex items-center gap-1">
                    <Sparkles className="w-3 h-3 shrink-0" /> #{userRank} • Champions zone
                  </span>
                ) : isPromoting ? (
                  <span className="text-emerald-200 font-bold flex items-center gap-1">
                    <ArrowUp className="w-3 h-3 shrink-0" /> #{userRank} • Promotion zone
                  </span>
                ) : isDemoting ? (
                  <span className="text-rose-200 font-bold flex items-center gap-1">
                    <ArrowDown className="w-3 h-3 shrink-0" /> #{userRank} • Demotion zone
                  </span>
                ) : (
                  <span>#{userRank} of {totalLearners}</span>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowRewardsModal(true)}
            className="shrink-0 flex flex-col items-end bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-xl transition border border-white/20 text-right cursor-pointer"
            title="Peržiūrėti prizus • View prizes"
          >
            <span className="text-base sm:text-lg font-black leading-tight">{progress.xp}</span>
            <span className="text-[9px] font-bold block uppercase tracking-wider opacity-90 text-amber-200">
              XP
            </span>
          </button>
        </div>

        {/* Mini Standings (Top 5 + User highlight) */}
        <div className="flex flex-col gap-1.5 mb-3">
          {isLoading && leaderboard.length === 0 ? (
            <div className="space-y-1.5 py-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-9 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="py-5 px-3 text-center rounded-xl bg-slate-50 border border-slate-100">
              <Users className="w-5 h-5 text-slate-400 mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-slate-700">No learners in this league yet</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Complete a lesson to claim #1</p>
            </div>
          ) : (
            <>
              {leaderboard.slice(0, 5).map((comp) => {
                const isTop3 = comp.rank <= 3;
                return (
                  <div
                    key={comp.id}
                    className={`flex items-center justify-between gap-2 p-2 rounded-xl text-xs font-bold transition-all ${
                      comp.isCurrentUser
                        ? 'bg-amber-50 text-amber-950 border-2 border-amber-300 ring-2 ring-amber-100 shadow-2xs'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-5 shrink-0 text-center font-black tabular-nums ${
                          comp.rank === 1
                            ? 'text-amber-500'
                            : comp.rank === 2
                            ? 'text-slate-400'
                            : comp.rank === 3
                            ? 'text-amber-700'
                            : 'text-slate-400'
                        }`}
                      >
                        #{comp.rank}
                      </span>

                      {/* Real avatar / photo or styled initials */}
                      <div className="relative shrink-0">
                        {comp.photoURL ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={comp.photoURL} alt={comp.name} className="h-6 w-6 rounded-full object-cover" />
                        ) : (
                          <div className={`h-6 w-6 rounded-lg bg-gradient-to-br ${comp.avatarColor} text-white text-[10px] font-black flex items-center justify-center shadow-2xs`}>
                            {comp.initials}
                          </div>
                        )}
                      </div>

                      <span className={`truncate min-w-0 flex-1 ${comp.isCurrentUser ? 'font-black text-amber-950' : 'font-medium'}`}>
                        {comp.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-slate-500 text-[11px] font-mono whitespace-nowrap tabular-nums">{comp.xp} XP</span>
                      {isTop3 && (
                        <span className="text-[9px] font-black uppercase text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded border border-emerald-200 shrink-0">
                          Top 3
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* If user is below top 5, show a pinned row for the user */}
              {userRank !== null && userRank > 5 && (
                <div className="mt-1 pt-1.5 border-t border-dashed border-slate-200">
                  <div className="flex items-center justify-between gap-2 p-2 rounded-xl text-xs font-bold bg-amber-50 text-amber-950 border-2 border-amber-300 ring-2 ring-amber-100 shadow-2xs">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="w-5 shrink-0 text-center font-black text-amber-800 tabular-nums">
                        #{userRank}
                      </span>
                      <div className="h-6 w-6 shrink-0 rounded-lg bg-gradient-to-br from-emerald-600 to-teal-700 text-white text-[10px] font-black flex items-center justify-center">
                        {userComp?.initials || 'L'}
                      </div>
                      <span className="truncate min-w-0 flex-1 font-black text-amber-950">
                        {userName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-amber-900 text-[11px] font-mono font-black whitespace-nowrap tabular-nums">{progress.xp} XP</span>
                      {leaderboard[2] && (
                        <span className="text-[9px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded whitespace-nowrap tabular-nums" title="Need XP for Top 3">
                          +{Math.max(0, leaderboard[2].xp - progress.xp + 1)} XP
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Links to Full Standings & Rewards Breakdown */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowRewardsModal(true)}
            className="text-[11px] font-extrabold text-amber-700 hover:text-amber-800 flex items-center gap-1 cursor-pointer"
          >
            <Award className="h-3.5 w-3.5 shrink-0" />
            <span>Prizai • Prizes</span>
          </button>

          <Link
            href="/leaderboard"
            className="text-xs font-black text-sky-600 hover:text-sky-700 hover:underline flex items-center gap-1"
          >
            <span>Visa lentelė{totalLearners > 0 ? ` (${totalLearners})` : ''}</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </Link>
        </div>
      </div>

      {/* Rewards Breakdown Modal */}
      {showRewardsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-pop">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border-2 border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{tierConfig.icon}</span>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {tierConfig.name} Prizai • Prizes
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Turnyras baigiasi sekmadienį 23:59 • Ends Sunday 23:59
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRewardsModal(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="p-3 rounded-2xl bg-gradient-to-r from-amber-50 to-yellow-50 border border-amber-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">🥇</span>
                  <div>
                    <h4 className="text-xs font-black text-slate-900">1-oji vieta • 1st Place</h4>
                    <p className="text-[10px] text-slate-500">Čempiono statusas + Pakilimas (Promotion)</p>
                  </div>
                </div>
                <span className="text-sm font-black text-amber-700">+{tierConfig.rewards.first} 💎 Gintarai (Gems)</span>
              </div>

              <div className="p-3 rounded-2xl bg-gradient-to-r from-slate-50 to-slate-100 border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">🥈</span>
                  <div>
                    <h4 className="text-xs font-black text-slate-900">2-oji vieta • 2nd Place</h4>
                    <p className="text-[10px] text-slate-500">Sidabrinis medalis + Pakilimas (Promotion)</p>
                  </div>
                </div>
                <span className="text-sm font-black text-slate-700">+{tierConfig.rewards.second} 💎 Gintarai (Gems)</span>
              </div>

              <div className="p-3 rounded-2xl bg-gradient-to-r from-orange-50 to-amber-50 border border-amber-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">🥉</span>
                  <div>
                    <h4 className="text-xs font-black text-slate-900">3-ioji vieta • 3rd Place</h4>
                    <p className="text-[10px] text-slate-500">Bronzinis medalis + Pakilimas (Promotion)</p>
                  </div>
                </div>
                <span className="text-sm font-black text-amber-800">+{tierConfig.rewards.third} 💎 Gintarai (Gems)</span>
              </div>
            </div>

            <div className="mt-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-semibold leading-relaxed">
              💡 <strong>Kaip pakilti į aukštesnę lygą? • How to promote:</strong> Užbaikite dienos pamokas ir praktikuokitės su DI tutoriumi, kad pasiektumėte Top 3 iki sekmadienio vakaro! (Complete lessons and practice with AI Tutor to reach Top 3 by Sunday!)
            </div>

            <button
              type="button"
              onClick={() => setShowRewardsModal(false)}
              className="btn-3d w-full mt-4 py-2.5 rounded-xl bg-slate-900 text-white font-black text-xs uppercase tracking-wider"
            >
              Supratau • Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
