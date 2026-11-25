<script setup lang="ts">
import { computed, ref } from "vue";
import { isNodeWeb } from "../../services/config";
import UiDialog from "../ui/UiDialog.vue";

// 임시 비밀번호 전달 화면(T03 후속). 값은 이 대화상자가 열려 있는 동안 부모 화면의 메모리에만 있고,
// 닫으면 부모가 지웁니다. 목록·로그·URL·브라우저 저장소(localStorage 등)에 넣지 않습니다. 실수로 닫히지 않게 바깥 클릭으로는 닫지 않습니다.
const props = defineProps<{ loginId: string; displayName: string; password: string; reason: "CREATED" | "RESET" | "RESUMED" }>();
const emit = defineEmits<{ close: [] }>();
const nodeMode = isNodeWeb();
const copyState = ref<"idle" | "copied" | "failed">("idle");
const lead = computed(() => ({
  CREATED: "계정을 만들었습니다. 아래 임시 비밀번호를 사용자에게 직접 전달해 주세요.",
  RESET: "비밀번호를 초기화했습니다. 이 사용자의 기존 로그인 세션은 끝났습니다. 아래 임시 비밀번호를 직접 전달해 주세요.",
  RESUMED: "끝나지 않았던 계정 생성을 마쳤습니다. 새로 만든 임시 비밀번호를 직접 전달해 주세요.",
})[props.reason]);

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.password);
    copyState.value = "copied";
  } catch {
    copyState.value = "failed";
  }
}
</script>

<template>
  <UiDialog title="임시 비밀번호 전달" persistent @close="emit('close')">
    <p>{{ lead }}</p>
    <dl class="detail-grid dialog-target">
      <div><dt>이름</dt><dd>{{ displayName }}</dd></div>
      <div><dt>로그인 아이디</dt><dd>{{ loginId }}</dd></div>
      <div class="credential-row"><dt>임시 비밀번호</dt><dd><code class="credential-value" translate="no" data-testid="temporary-password">{{ password }}</code></dd></div>
    </dl>
    <ul class="credential-notes">
      <li>이 창을 닫으면 다시 볼 수 없습니다. 서버도 이 값을 저장·기록하지 않습니다. 잃어버리면 비밀번호를 다시 초기화해 주세요.</li>
      <li>메일로 보내지 않습니다. 사용자에게 대면 또는 전화로 직접 전달하고, 복사했다면 전달 뒤 클립보드를 비워 주세요.</li>
      <li v-if="nodeMode">임시 비밀번호로 로그인하면 비밀번호 변경 창이 열립니다. 새 비밀번호를 설정하면 목록의 ‘임시 비밀번호’ 표시가 사라집니다.</li>
      <li v-else>사용자 본인의 비밀번호 변경과 첫 로그인 변경 강제 기능은 제공하지 않습니다. 비밀번호를 잊은 시술자·관리자에게는 관리자에게 초기화를 요청하도록 안내해 주세요. 목록에는 '임시 비밀번호' 표시가 남습니다.</li>
    </ul>
    <div class="action-bar">
      <p class="field-help" role="status">{{ copyState === "copied" ? "복사했습니다." : copyState === "failed" ? "복사하지 못했습니다. 직접 옮겨 적어 주세요." : "" }}</p>
      <button class="secondary-button" type="button" @click="copy">비밀번호 복사</button>
      <button class="primary-button" type="button" @click="emit('close')">전달했습니다 · 닫기</button>
    </div>
  </UiDialog>
</template>
