import type { Ref } from "vue";
import { useMediaQuery } from "./useMediaQuery";
/** 사진 선택 행동만 정합니다. 권한·기기 이름·화면 폭을 추정하지 않습니다. */
export const TOUCH_INPUT_QUERY = "(hover: none) and (pointer: coarse)";
export function useTouchInput(): Readonly<Ref<boolean>> { return useMediaQuery(TOUCH_INPUT_QUERY); }
