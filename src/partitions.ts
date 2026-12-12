import fs from "node:fs";
import path from "node:path";
import type { Tab } from "./stores/tabs/common";

export function pruneUnusedPartitions(
  tabs: readonly Pick<Tab, "id">[],
  previouslyClosedTab: Pick<Tab, "id"> | null | undefined,
  userDataPath: string
): void {
  const partitionsDirectoryPath = path.join(userDataPath, "Partitions");

  if (!fs.existsSync(partitionsDirectoryPath)) return;

  let partitions: string[];
  try {
    partitions = fs.readdirSync(partitionsDirectoryPath);
  } catch (error) {
    console.error("Failed to read partitions directory:", error);
    return;
  }

  const validTabIds = new Set(tabs.map((tab) => tab.id.toLowerCase()));
  if (previouslyClosedTab) {
    validTabIds.add(previouslyClosedTab.id.toLowerCase());
  }

  for (const partitionName of partitions) {
    if (validTabIds.has(partitionName.toLowerCase())) continue;

    const partitionPath = path.join(partitionsDirectoryPath, partitionName);
    try {
      fs.rmSync(partitionPath, {
        recursive: true,
        force: true,
      });
    } catch (error) {
      console.error(
        `Failed to remove unused partition "${partitionName}":`,
        error
      );
    }
  }
}
