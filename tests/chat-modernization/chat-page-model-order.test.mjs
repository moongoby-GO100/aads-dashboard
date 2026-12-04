import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPageFunctions, pagePath, source } from "./source-loader.mjs";

test("the chat page keeps its executable-model and current-selection filters when ordering", () => {
  const { isSelectableRegistryModel } = loadPageFunctions(["isSelectableRegistryModel"]);
  const rows = [
    { model_id: "executable", is_executable: true, is_selectable: false },
    { model_id: "inactive", is_executable: true, is_active: false },
    { model_id: "alias", is_executable: true, metadata: { alias_of: "executable" } },
    { model_id: "unexecutable", is_executable: false, is_selectable: true },
  ];
  assert.deepEqual(rows.filter(isSelectableRegistryModel).map(({ model_id }) => model_id), ["executable"]);

  const page = source(pagePath);
  const options = page.slice(page.indexOf("const allSelectableModels"), page.indexOf("const latestModels"));
  assert.match(options, /\.filter\(isSelectableRegistryModel\)/);
  assert.match(options, /\.filter\(\(option\) => !option\.isHidden \|\| option\.id === currentModelId \|\| option\.modelId === currentModelId\)/);
  assert.doesNotMatch(options, /isChatModelSelectable|option\.isSelectable/);
});
