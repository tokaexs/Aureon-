import * as THREE from 'three';
import {
  CastleMaterials,
  CastleTextures,
  createCastleMaterials,
  createCastleTextures,
} from './castleTextures';
import { buildCenterConnector } from './centerConnector';
import { buildEastTowers } from './eastTowers';
import { buildEastWing } from './eastWing';
import { GeometryBucketBuilder } from './geometryKit';
import { buildCliffTerrain } from './terrain';
import { buildWestWing } from './westWing';

export interface HogwartsCastleInstance {
  rootGroup: THREE.Group;
  materials: CastleMaterials;
  textures: CastleTextures;
  update: (dt: number, elapsed: number) => void;
}

let cachedCastle: HogwartsCastleInstance | null = null;

function buildHogwartsCastle(): HogwartsCastleInstance {
  const textures = createCastleTextures();
  const materials = createCastleMaterials(textures);

  const rootGroup = new THREE.Group();
  rootGroup.name = 'hogwarts-castle-diorama';

  const terrainGroup = buildCliffTerrain(materials);
  rootGroup.add(terrainGroup);

  const kit = new GeometryBucketBuilder(materials);
  buildWestWing(kit);
  buildCenterConnector(kit);
  const { clockGroup, clockHands } = buildEastTowers(kit, materials);
  buildEastWing(kit);

  const { group: archGroup } = kit.buildMeshes();
  rootGroup.add(archGroup);
  rootGroup.add(clockGroup);

  let clockAngleOffset = 0;
  function updateClockHands(elapsed: number): void {
    const now = new Date();
    const hours = (now.getHours() % 12) + now.getMinutes() / 60;
    const mins = now.getMinutes() + now.getSeconds() / 60 + elapsed * 0.08;
    const minAngle = -(mins / 60) * Math.PI * 2;
    const hourAngle = -(hours / 12) * Math.PI * 2 + clockAngleOffset;

    for (const pair of clockHands) {
      pair.minPivot.rotation.z = minAngle;
      pair.hourPivot.rotation.z = hourAngle;
    }
  }
  updateClockHands(0);

  return {
    rootGroup,
    materials,
    textures,
    update(dt: number, elapsed: number) {
      clockAngleOffset -= dt * 0.002;
      updateClockHands(elapsed);
    },
  };
}

/**
 * Returns a module-cached singleton 3D Hogwarts Castle so entering/exiting
 * Hogwarts mode is instant with zero repeated texture/geometry rebuilds.
 */
export function getCachedHogwartsCastle(): HogwartsCastleInstance {
  if (!cachedCastle) {
    cachedCastle = buildHogwartsCastle();
  }
  return cachedCastle;
}
