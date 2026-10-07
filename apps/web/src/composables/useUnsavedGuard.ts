import { onMounted, onUnmounted, ref } from "vue";
import { useRoute, useRouter, type LocationQuery } from "vue-router";
import { useSessionStore } from "../stores/session";

export type PendingLeave = { to: string; reason: "UNSAVED" | "BUSY" };

/**
 * 이 화면 경로를 떠나기 전에 확인합니다(P14와 같은 방식, 상담 작업 화면과 같은 문구).
 * - UNSAVED: 저장하지 않은 입력이 있음.
 * - BUSY: 저장 요청을 이미 보냈고 결과를 기다리는 중(2026-10-05 검토 보완: 전에는 처리 중에 보호를 풀어 실패 안내와 입력이 사라짐).
 *   이동해도 서버 요청은 취소되지 않으므로 그렇게 안내하고, 결과가 도착하면 화면이 clearBusy()로 안내를 닫고 결과를 보여 줍니다.
 * 사용자가 이동을 확정하면(leave) 그 이동이 끝날 때까지 "떠나는 중"입니다. 화면은 늦게 도착한 결과를 처리하기 전에 settleLeave()로
 * 이동 결과를 기다려, 이동이 끝났으면 결과를 화면에 적용하지 않고(목적지를 바꾸지 않음), 이동이 취소·실패해 화면에 남았으면 결과를 적용합니다
 * (2026-10-05 재검토 보완: 전에는 이동 중 도착한 등록 성공이 새 환자 상세로 목적지를 바꿈).
 * 인증 만료·계정 비활성·다른 탭 로그아웃으로 세션이 이미 끝난 뒤의 강제 이동은 막지 않습니다(입력은 화면과 함께 사라짐).
 * 사용자 로그아웃(/logout)은 이 확인을 먼저 거칩니다.
 * 같은 경로 안의 이동(쿼리·해시)은 기본으로 막지 않습니다. guardQuery에 적은 쿼리 값(예: 신규 접수의 patientId)이 바뀌거나 사라지는 이동만
 * 이 화면을 떠나는 것으로 보고 같은 확인을 거칩니다(메뉴 이동·환자 선택·뒤로/앞으로 이동 모두, 2026-10-07 재검토 보완). 이 경우 경로가 같아
 * settleLeave()는 true를 돌려주므로, 화면은 결과를 적용하기 전에 자기 대상(예: 환자)이 그대로인지도 따로 확인해야 합니다.
 */
export function useUnsavedGuard(options: { isDirty: () => boolean; isBusy?: () => boolean; guardQuery?: readonly string[] }) {
  const router = useRouter();
  const route = useRoute();
  const session = useSessionStore();
  const pending = ref<PendingLeave | null>(null);
  let bypass = false;
  let removeGuard: (() => void) | null = null;
  /** 확정한 이동이 끝날 때 풀리는 약속(떠나는 중이 아니면 null). */
  let leaving: Promise<void> | null = null;
  let ownPath = route.path;
  onMounted(() => {
    ownPath = route.path;
    removeGuard = router.beforeEach((to, from) => {
      if (session.status !== "authenticated") return;
      if (from.path !== ownPath) return;
      if (to.path === from.path && !guardedQueryChanged(to.query, from.query)) return;
      if (bypass) { bypass = false; return; }
      if (options.isBusy?.()) { pending.value = { to: to.fullPath, reason: "BUSY" }; return false; }
      if (!options.isDirty()) return;
      pending.value = { to: to.fullPath, reason: "UNSAVED" };
      return false;
    });
  });
  onUnmounted(() => removeGuard?.());
  /** guardQuery에 적은 쿼리 값이 바뀌었는지(없어진 경우 포함). 그 밖의 쿼리·해시 변화는 이 화면에 머무는 이동으로 봅니다. */
  function guardedQueryChanged(to: LocationQuery, from: LocationQuery): boolean {
    return (options.guardQuery ?? []).some((key) => JSON.stringify(to[key] ?? null) !== JSON.stringify(from[key] ?? null));
  }
  function stay(): void {
    pending.value = null;
  }
  /** 확인 뒤 원래 가려던 곳으로 이동합니다. discard는 화면 입력을 버리는 처리입니다(처리 중 요청은 취소하지 않음). */
  function leave(discard: () => void = () => undefined): void {
    const target = pending.value?.to;
    pending.value = null;
    discard();
    if (!target) return;
    bypass = true;
    const navigation = router.push(target).then(() => undefined, () => undefined).finally(() => {
      bypass = false;
      if (leaving === navigation) leaving = null;
    });
    leaving = navigation;
  }
  /**
   * 늦게 도착한 결과를 적용해도 되는지 판단합니다. 확정한 이동이 진행 중이면 끝날 때까지 기다리고, 그 뒤 이 화면 경로에 남아 있으면 true
   * (이동이 취소·실패함 → 결과 적용), 다른 경로로 떠났으면 false(결과를 적용하지 않음, 요청 자체는 이미 서버에서 처리됨)입니다.
   */
  async function settleLeave(): Promise<boolean> {
    while (leaving) await leaving;
    return router.currentRoute.value.path === ownPath;
  }
  /** 저장 결과가 도착해 처리 중 안내를 닫습니다(입력 미저장 안내는 그대로). */
  function clearBusy(): void {
    if (pending.value?.reason === "BUSY") pending.value = null;
  }
  return { pending, stay, leave, clearBusy, settleLeave };
}
