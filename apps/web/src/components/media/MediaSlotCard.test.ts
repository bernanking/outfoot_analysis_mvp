import PrimeVue from "primevue/config";
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MediaSlotCard from "./MediaSlotCard.vue";
import { syntheticMediaAsset, syntheticMediaList } from "./mediaTest";
import { chooseOption, closeOptionList, dropdownTrigger, openOptions } from "../../test/dom";
import { chooseFile } from "../../test/files";
const empty = { kind: "FOOTPRINT", laterality: "LEFT", canEdit: true, need: "REQUIRED", footprintSlot: syntheticMediaList().slots[0], touch: true } as const;
describe("MediaSlotCard 선택과 권한", () => {
  it.each(["capture-input", "upload-input"])("%s는 선택 대상 4개와 파일만 전달한다", async id => {
    const wrapper = mount(MediaSlotCard, { props: empty });
    const file = await chooseFile(wrapper.get(`[data-test="${id}"]`));
    expect(wrapper.emitted("pick")?.[0]).toEqual([file, { mediaType: "FOOTPRINT", laterality: "LEFT", toeNumber: null, replaceAssetId: null }]);
    expect(wrapper.text()).toContain("기본 필요"); wrapper.unmount();
  });
  it("입력 형식은 둘 다 제한하며 카메라 입력만 capture를 둔다", async () => {
    const wrapper = mount(MediaSlotCard, { props: empty });
    for (const id of ["capture-input", "upload-input"]) expect(wrapper.get(`[data-test="${id}"]`).attributes("accept")).toBe("image/jpeg,image/png,image/webp");
    expect(wrapper.get('[data-test="capture-input"]').attributes('capture')).toBe('environment');
    expect(wrapper.get('[data-test="upload-input"]').attributes('capture')).toBeUndefined();
    await wrapper.setProps({ touch: false }); expect(wrapper.find('[data-test="capture-input"]').exists()).toBe(false);
    expect(wrapper.findAll('button').some(b => b.text() === '이미지 업로드')).toBe(true); wrapper.unmount();
  });
  it("사진의 좌우·발가락을 전달하고 미지정으로 바꾸면 발가락을 비운다", async () => {
    const wrapper = mount(MediaSlotCard, {
      attachTo: document.body, global: { plugins: [PrimeVue] }, props: { kind: "NAIL_PHOTO", canEdit: true },
    });
    const side = wrapper.get('[data-test="laterality"]');
    const toe = wrapper.get('[data-test="toe-number"]');
    expect(dropdownTrigger(toe).attributes("aria-disabled")).toBe("true");
    await chooseOption(side, "오른쪽");
    expect(dropdownTrigger(toe).text()).toBe("지정하지 않음");
    const choices = await openOptions(toe);
    expect(choices.get('[role="option"][aria-selected="true"]').attributes("aria-label")).toBe("지정하지 않음");
    await chooseOption(toe, "R3");
    await chooseFile(wrapper.get('[data-test="upload-input"]'));
    expect(wrapper.emitted('pick')?.[0]?.[1]).toEqual({ mediaType:'NAIL_PHOTO',laterality:'RIGHT',toeNumber:3,replaceAssetId:null });
    await chooseOption(toe, "지정하지 않음");
    expect((await openOptions(toe)).get('[role="option"][aria-selected="true"]').attributes("aria-label")).toBe("지정하지 않음");
    await closeOptionList(toe);
    await chooseFile(wrapper.get('[data-test="upload-input"]'));
    expect(wrapper.emitted("pick")?.[1]?.[1]).toMatchObject({ laterality: "RIGHT", toeNumber: null });
    await chooseOption(toe, "R3");
    await chooseOption(side, "좌우 미지정");
    await chooseFile(wrapper.get('[data-test="upload-input"]'));
    expect(wrapper.emitted("pick")?.[2]?.[1]).toMatchObject({ laterality: "UNSPECIFIED", toeNumber: null });
    wrapper.unmount();
  });
  it("교체 입력은 고른 자산의 ID·유형·좌우·발가락이며 capture가 없다", async () => {
    const asset=syntheticMediaAsset({mediaType:'NAIL_PHOTO',laterality:'RIGHT',toeNumber:4});
    const wrapper=mount(MediaSlotCard,{props:{kind:'NAIL_PHOTO',asset,canEdit:true,touch:true}});
    expect(wrapper.get('[data-test="replace-input"]').attributes('capture')).toBeUndefined();
    const file=await chooseFile(wrapper.get('[data-test="replace-input"]'));
    expect(wrapper.emitted('pick')?.[0]).toEqual([file,{mediaType:'NAIL_PHOTO',laterality:'RIGHT',toeNumber:4,replaceAssetId:asset.id}]); wrapper.unmount();
  });
  it.each([true,false])("조회 전용은 터치=%s에도 변경 입력을 노출하지 않는다", touch => {
    const wrapper=mount(MediaSlotCard,{props:{...empty,touch,canEdit:false,asset:syntheticMediaAsset({mediaType:'FOOTPRINT'})}});
    expect(wrapper.findAll('input,[role="combobox"],textarea')).toHaveLength(0);
    expect(wrapper.findAll('button').map(b=>b.text())).toEqual(['사진 보기','원본 다운로드']); wrapper.unmount();
  });
  it("busy는 선택·편집·이벤트 전송을 막고 촬영 불가 기록은 빈 칸만 제공한다", async () => {
    const wrapper=mount(MediaSlotCard,{props:{...empty,busy:true,slotDraft:{version:0,state:'NOT_PROVIDED',reason:''}}});
    expect(wrapper.get('details summary').text()).toBe('촬영 불가·미제공으로 기록');
    await chooseFile(wrapper.get('[data-test="upload-input"]')); expect(wrapper.emitted('pick')).toBeUndefined();
    expect(wrapper.findAll('input,textarea,button').every(el=>el.attributes('disabled')!==undefined)).toBe(true);
    await wrapper.setProps({asset:syntheticMediaAsset({mediaType:'FOOTPRINT'})}); expect(wrapper.find('details').exists()).toBe(false); wrapper.unmount();
  });
});


it("촬영·업로드의 접근성 이름에 카드 대상을 포함한다",()=>{
  const wrapper=mount(MediaSlotCard,{props:empty});
  for(const text of ['사진 촬영','이미지 업로드']) expect(wrapper.findAll('button').find(button=>button.text()===text)?.attributes('aria-label')).toBe(`왼쪽 발도장 ${text}`);
  wrapper.unmount();
});
it.each([['STAFF','방문 촬영'],['QUESTIONNAIRE','질문지 사진']] as const)("%s 출처를 카드에서 구분한다",(source,label)=>{
  const wrapper=mount(MediaSlotCard,{props:{kind:'FOOT_PHOTO',asset:syntheticMediaAsset({source,uploadedByName:null}),canEdit:false}});
  expect(wrapper.findAll('.field-help')[0]!.text()).toContain(label);
  if(source === 'QUESTIONNAIRE') expect(wrapper.findAll('.field-help')[0]!.text()).not.toContain('시술자·관리자');
  wrapper.unmount();
});
