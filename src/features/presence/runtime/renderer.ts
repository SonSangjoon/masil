import type GUI from "lil-gui";
import type { Draw, Gpu, Surface } from "vgpu";
import { frame, init, surface } from "vgpu";
import { perspectiveCamera } from "vgpu/scene";
import type { HeroFractalDebugDraws } from "./hero-fractal-debug-draws";
import { loadHeroGlassAssets, type HeroGlassAssets } from "./hero-glass-assets";
import {
  createCameraControls,
  createHeroFractalScene,
  HERO_FLOOR_AO_DEFAULTS,
  modelMatrix,
  renderHeroFractalScene,
  resizeHeroFractalScene,
  setHeroFractalSceneSettings,
  type HeroBehaviorWeights,
  type HeroFloorAo,
  type HeroFractalScene,
} from "./scene";
import {
  HERO_FRACTAL_CAMERA,
  HERO_FRACTAL_GLASS,
  HERO_FRACTAL_MATERIAL,
  HERO_ORB_MATERIAL,
  type HeroFractalMaterial,
} from "./settings";

const HERO_LIGHT_CLEAR: [number, number, number, number] = [
  247 / 255,
  244 / 255,
  237 / 255,
  1,
];
const ENVIRONMENT_SPHERE_MODEL = modelMatrix(1, [0, 0, 0]);
const GLASS_MODEL_MATRIX = modelMatrix(1, [0, 0, 0]);
const ENVIRONMENT_DEBUG_CAMERA_POSITION = [0, 0, 3] as const;
const WORLD_AXES_MODEL_MATRIX = modelMatrix(1.45, [0, 0, 0]);
const CAMERA_TARGET_AXES_SCALE = 0.22;
const SPHERE_MORPH_DURATION_MS = 1040;
const BEHAVIOR_TRANSITION_DURATION_MS = 1080;

type MutableBehaviorWeights = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

function behaviorWeightsFor(value: number): MutableBehaviorWeights {
  const index = Math.round(Math.min(7, Math.max(0, value)));
  return [
    index === 0 ? 1 : 0,
    index === 1 ? 1 : 0,
    index === 2 ? 1 : 0,
    index === 3 ? 1 : 0,
    index === 4 ? 1 : 0,
    index === 5 ? 1 : 0,
    index === 6 ? 1 : 0,
    index === 7 ? 1 : 0,
  ];
}

function copyBehaviorWeights(
  weights: HeroBehaviorWeights,
): MutableBehaviorWeights {
  return [
    weights[0],
    weights[1],
    weights[2],
    weights[3],
    weights[4],
    weights[5],
    weights[6],
    weights[7],
  ];
}

interface RendererOptions {
  readonly environment: Promise<HTMLImageElement>;
  readonly canvas: HTMLCanvasElement;
  readonly debugControls?: boolean;
  readonly transparent?: boolean;
}

interface Renderer {
  readonly ready: Promise<void>;
  setMotionPaused(paused: boolean): void;
  setSphereMix(value: number): void;
  setVitality(value: number): void;
  setTransition(value: number): void;
  setForm(value: number): void;
  setBehavior(value: number): void;
  react(kind: "recoil" | "celebrate"): void;
  dispose(): void;
}

type DebugView = "final" | "environment" | "reflection";

interface MutableHeroFractalMaterial {
  baseColor: [number, number, number];
  roughness: number;
  diffuseStrength: number;
  specularStrength: number;
  ambientStrength: number;
}

function createMaterialDebugGui(
  GuiConstructor: typeof GUI,
  container: HTMLElement | undefined,
  camera: {
    position: [number, number, number];
    target: [number, number, number];
    up: [number, number, number];
    fov: number;
    maxMouseRotation: number;
    mouseLerp: number;
  },
  fractalMaterial: MutableHeroFractalMaterial,
  orbMaterial: MutableHeroFractalMaterial,
  glass: {
    fractalScale: number;
    orbScale: number;
    orbOffsetY: number;
    sphereMix: number;
    ior: number;
    reflectionStrength: number;
    backOpacity: number;
    absorption: [number, number, number];
    frostRadius: number;
    dispersion: number;
    iridescenceStrength: number;
    iridescenceFrequency: number;
    environmentRotation: [number, number, number];
    environmentExposure: number;
  },
  floorAo: HeroFloorAo,
  debug: {
    view: DebugView;
    wireframe: boolean;
    floorGrid: boolean;
    coloredAxes: boolean;
    cameraTarget: boolean;
  },
  requestDraw: () => void,
): GUI {
  const gui = new GuiConstructor({
    title: "Glass fractal material",
    container,
    width: 290,
  });
  gui.domElement.dataset.heroFractalMaterialGui = "";
  Object.assign(gui.domElement.style, {
    position: "absolute",
    top: "16px",
    left: "16px",
    right: "auto",
    zIndex: "10",
  });

  const debugFolder = gui.addFolder("Debug");
  debugFolder
    .add(debug, "view", ["final", "environment", "reflection"])
    .name("view");
  for (const [property, label] of [
    ["wireframe", "Wireframe"],
    ["floorGrid", "Floor grid"],
    ["coloredAxes", "Colored axes"],
    ["cameraTarget", "Camera target"],
  ] as const) {
    debugFolder.add(debug, property).name(label);
  }

  const cameraFolder = gui.addFolder("Camera");
  addVector3Controllers(cameraFolder, camera.position, "position", -10, 10);
  addVector3Controllers(cameraFolder, camera.target, "target", -3, 3);
  addNumberControllers(cameraFolder, camera, [
    ["fov", "FOV", 10, 100, 0.1],
    ["maxMouseRotation", "max rotation", 0, 15, 0.1],
    ["mouseLerp", "lerp", 0.01, 1, 0.01],
  ]);

  const fractalFolder = gui.addFolder("Fractal material");
  addMaterialControllers(fractalFolder, fractalMaterial);
  fractalFolder.add(glass, "fractalScale", 0.35, 0.99, 0.005).name("scale");

  const orbFolder = gui.addFolder("Orb material");
  addMaterialControllers(orbFolder, orbMaterial);
  orbFolder.add(glass, "orbScale", 0.35, 0.99, 0.005).name("scale");
  orbFolder.add(glass, "orbOffsetY", -0.5, 0.5, 0.005).name("offset y");

  const glassFolder = gui.addFolder("Glass");
  glassFolder.addColor(glass, "absorption", 1).name("absorption");
  addNumberControllers(glassFolder, glass, [
    ["ior", "IOR", 1.001, 2.2, 0.001],
    ["reflectionStrength", "reflection", 0, 4, 0.01],
    ["backOpacity", "back opacity", 0, 1, 0.01],
    ["frostRadius", "frost radius px", 0, 3, 0.05],
    ["dispersion", "RGB shift", 0, 0.1, 0.0005],
    ["iridescenceStrength", "iridescence", 0, 0.25, 0.005],
    ["iridescenceFrequency", "iridescence frequency", 0.25, 6, 0.05],
  ]);

  const floorAoFolder = gui.addFolder("Floor AO");
  addNumberControllers(floorAoFolder, floorAo, [
    ["glassAoScale", "glass scale", 0.25, 2, 0.01],
    ["glassAoAmplitude", "glass amplitude", 0, 2, 0.01],
    ["glassAoOpacity", "glass opacity", 0, 1, 0.01],
    ["fractalAoScale", "fractal scale", 0.25, 2, 0.01],
    ["fractalAoAmplitude", "fractal amplitude", 0, 2, 0.01],
    ["fractalAoOpacity", "fractal opacity", 0, 1, 0.01],
    ["orbAoScale", "orb scale", 0.25, 2, 0.01],
    ["orbAoAmplitude", "orb amplitude", 0, 2, 0.01],
    ["orbAoOpacity", "orb opacity", 0, 1, 0.01],
  ]);

  const environmentFolder = gui.addFolder("Environment");
  addVector3Controllers(
    environmentFolder,
    glass.environmentRotation,
    "rotation",
    -180,
    180,
    0.1,
  );
  environmentFolder
    .add(glass, "environmentExposure", 0.1, 8, 0.01)
    .name("exposure");

  gui.onChange(requestDraw);
  gui.close();
  return gui;
}

function addVector3Controllers(
  folder: GUI,
  vector: [number, number, number],
  label: string,
  min: number,
  max: number,
  step = 0.01,
): void {
  folder.add(vector, "0", min, max, step).name(`${label} x`);
  folder.add(vector, "1", min, max, step).name(`${label} y`);
  folder.add(vector, "2", min, max, step).name(`${label} z`);
}

function addNumberControllers(
  folder: GUI,
  target: object,
  controls: readonly (readonly [string, string, number, number, number])[],
): void {
  for (const [property, label, min, max, step] of controls) {
    folder
      .add(target as Record<string, number>, property, min, max, step)
      .name(label);
  }
}

function addMaterialControllers(
  folder: GUI,
  material: MutableHeroFractalMaterial,
): void {
  folder.addColor(material, "baseColor", 1).name("base color");
  addNumberControllers(folder, material, [
    ["roughness", "roughness", 0, 1, 0.01],
    ["diffuseStrength", "diffuse strength", 0, 2, 0.01],
    ["specularStrength", "specular strength", 0, 2, 0.01],
    ["ambientStrength", "ambient fill", 0, 1, 0.01],
  ]);
}

function copyMaterial(
  material: Readonly<HeroFractalMaterial>,
): MutableHeroFractalMaterial {
  return {
    baseColor: [...material.baseColor],
    roughness: material.roughness,
    diffuseStrength: material.diffuseStrength,
    specularStrength: material.specularStrength,
    ambientStrength: material.ambientStrength,
  };
}

/** Continuously animated renderer for MASIL's responsive living presence. */
export function createRenderer(options: RendererOptions): Renderer {
  let disposed = false;
  let failureStarted = false;
  const abort = new AbortController();
  let gpu: Gpu | undefined;
  let canvasSurface: Surface | undefined;
  let draws: HeroFractalDebugDraws | undefined;
  let coreScene: HeroFractalScene | undefined;
  let assets: HeroGlassAssets | undefined;
  let debugGui: GUI | undefined;
  let observer: ResizeObserver | undefined;
  let motionPaused = false;
  let drawFrame = 0;
  let needsResize = true;
  let morphing = false;
  let morphStartTime = 0;
  let morphStartMix = HERO_FRACTAL_GLASS.sphereMix;
  let morphTargetMix = HERO_FRACTAL_GLASS.sphereMix;
  let morphDirection = 1;
  let orbEpoch = performance.now();
  let orbTime = 0;
  let vitalityCurrent = 0.42;
  let vitalityTarget = 0.42;
  let transitionCurrent = 0;
  let transitionTarget = 0;
  let formCurrent = 0;
  let formTarget = 0;
  let behaviorCurrent = behaviorWeightsFor(0);
  let behaviorStart = behaviorWeightsFor(0);
  let behaviorTarget = behaviorWeightsFor(0);
  let behaviorTargetIndex = 0;
  let behaviorTransitionStartTime = Number.NEGATIVE_INFINITY;
  let behaviorTransitionActive = false;
  let reactionDirection = 0;
  let reactionStartTime = Number.NEGATIVE_INFINITY;
  let reactionDuration = 0;
  let reactionValue = 0;
  let reactionPhase = 0;
  let isCanvasVisible = true;
  let visibilityObserver: IntersectionObserver | undefined;
  let pointerTargetX = 0;
  let pointerTargetY = 0;
  let pointerCurrentX = 0;
  let pointerCurrentY = 0;
  let lastDpr = typeof window === "undefined" ? 1 : window.devicePixelRatio;
  const fractalMaterial = copyMaterial(HERO_FRACTAL_MATERIAL);
  const orbMaterial = copyMaterial(HERO_ORB_MATERIAL);
  const floorAo = { ...HERO_FLOOR_AO_DEFAULTS };
  const glass = {
    ...HERO_FRACTAL_GLASS,
    absorption: [...HERO_FRACTAL_GLASS.absorption] as [number, number, number],
    environmentRotation: [...HERO_FRACTAL_GLASS.environmentRotation] as [
      number,
      number,
      number,
    ],
  };
  const cameraControls = createCameraControls(HERO_FRACTAL_CAMERA);
  const debugQuery = new URLSearchParams(window.location.search);
  const debug = {
    view: (debugQuery.get("debug") === "reflection"
      ? "reflection"
      : "final") as DebugView,
    wireframe: false,
    floorGrid: false,
    coloredAxes: false,
    cameraTarget: false,
  };
  const drawHero = () => {
    if (disposed || !gpu || !canvasSurface || !coreScene || !assets) return;

    const state = setHeroFractalSceneSettings(
      coreScene,
      assets,
      canvasSurface.size,
      {
        camera: HERO_FRACTAL_CAMERA,
        fractalMaterial,
        orbMaterial,
        glass,
        time: orbTime,
        vitality: vitalityCurrent,
        transition: transitionCurrent,
        form: formCurrent,
        behaviorWeights: behaviorCurrent,
        reaction: reactionValue,
        reactionPhase,
        view: {
          ...cameraControls,
          pointer: [pointerCurrentX, pointerCurrentY],
        },
        floorAo,
        floorGrid: debug.floorGrid,
        morphDirection,
        reflectionDebug: debug.view === "reflection",
      },
    );
    const activeDebugDraws = draws;
    if (activeDebugDraws) {
      const environmentCamera = perspectiveCamera({
        fov: 45,
        aspect: canvasSurface.size[0] / Math.max(canvasSurface.size[1], 1),
        near: 0.05,
        far: 10,
        position: ENVIRONMENT_DEBUG_CAMERA_POSITION,
        target: [0, 0, 0],
      });
      activeDebugDraws.glassWireframe.set({
        params: {
          viewProjection: state.viewProjection,
          model: GLASS_MODEL_MATRIX,
          meshMin: activeDebugDraws.glassMesh.meshMin,
          meshMax: activeDebugDraws.glassMesh.meshMax,
        },
      });
      activeDebugDraws.fractalWireframe.set({
        params: {
          viewProjection: state.viewProjection,
          model: state.fractalModel,
          meshMin: activeDebugDraws.fractalMesh.meshMin,
          meshMax: activeDebugDraws.fractalMesh.meshMax,
          sphereMix: state.sphereMix,
          time: state.time,
        },
      });
      activeDebugDraws.environmentSphere.set({
        params: {
          viewProjection: environmentCamera.viewProjectionMatrix,
          model: ENVIRONMENT_SPHERE_MODEL,
          cameraPosition: ENVIRONMENT_DEBUG_CAMERA_POSITION,
          environmentRotation: state.environmentRotation,
          environmentExposure: glass.environmentExposure,
        },
        environmentTexture: assets.environmentView,
        environmentSampler: coreScene.environmentSampler,
      });
      const debugAxesParams = {
        viewProjection: state.viewProjection,
        resolution: canvasSurface.size,
        lineWidth: 2.5,
        opacity: 0.94,
      };
      activeDebugDraws.worldAxes.set({
        params: {
          ...debugAxesParams,
          model: WORLD_AXES_MODEL_MATRIX,
        },
      });
      activeDebugDraws.cameraTargetAxes.set({
        params: {
          ...debugAxesParams,
          model: modelMatrix(CAMERA_TARGET_AXES_SCALE, cameraControls.target),
          lineWidth: 3.5,
        },
      });
    }

    const currentGpu = gpu;
    const currentSurface = canvasSurface;
    if (debug.view === "environment" && activeDebugDraws) {
      frame(currentGpu, (currentFrame) => {
        currentFrame.pass(
          {
            target: currentSurface,
            clear: HERO_LIGHT_CLEAR,
          },
          (pass) => pass.draw(activeDebugDraws.environmentSphere),
        );
      });
      return;
    }
    const finalDebugDraws: Draw[] = [];
    if (debug.wireframe && activeDebugDraws) {
      finalDebugDraws.push(
        activeDebugDraws.glassWireframe,
        activeDebugDraws.fractalWireframe,
      );
    }
    if (debug.coloredAxes && activeDebugDraws)
      finalDebugDraws.push(activeDebugDraws.worldAxes);
    if (debug.cameraTarget && activeDebugDraws)
      finalDebugDraws.push(activeDebugDraws.cameraTargetAxes);
    renderHeroFractalScene(
      currentGpu,
      currentSurface,
      coreScene,
      finalDebugDraws,
    );
  };

  const animateOrb = (time: number) => {
    orbTime = (time - orbEpoch) * 0.001;
    vitalityCurrent += (vitalityTarget - vitalityCurrent) * 0.035;
    transitionCurrent += (transitionTarget - transitionCurrent) * 0.065;
    formCurrent += (formTarget - formCurrent) * 0.048;
    if (behaviorTransitionActive) {
      const behaviorProgress = Math.min(
        1,
        Math.max(
          0,
          (time - behaviorTransitionStartTime) /
            BEHAVIOR_TRANSITION_DURATION_MS,
        ),
      );
      const behaviorEase =
        behaviorProgress * behaviorProgress * (3 - 2 * behaviorProgress);
      for (let index = 0; index < behaviorCurrent.length; index += 1) {
        behaviorCurrent[index] =
          behaviorStart[index] +
          (behaviorTarget[index] - behaviorStart[index]) * behaviorEase;
      }
      if (behaviorProgress >= 1) {
        behaviorCurrent = copyBehaviorWeights(behaviorTarget);
        behaviorTransitionActive = false;
      }
    }
    const reactionElapsed = time - reactionStartTime;
    if (reactionElapsed >= 0 && reactionElapsed < reactionDuration) {
      reactionPhase = reactionElapsed / reactionDuration;
      const envelope =
        Math.sin(reactionPhase * Math.PI) * (1 - reactionPhase * 0.16);
      reactionValue = reactionDirection * envelope;
    } else {
      reactionValue = 0;
      reactionPhase = 0;
    }
    if (Math.abs(vitalityTarget - vitalityCurrent) < 0.0005) {
      vitalityCurrent = vitalityTarget;
    }
    if (Math.abs(transitionTarget - transitionCurrent) < 0.0005) {
      transitionCurrent = transitionTarget;
    }
    if (Math.abs(formTarget - formCurrent) < 0.0005) {
      formCurrent = formTarget;
    }
  };

  const animateSphereMorph = (time: number) => {
    const progress = Math.min(
      1,
      Math.max(0, (time - morphStartTime) / SPHERE_MORPH_DURATION_MS),
    );
    const easedProgress = 1 - (1 - progress) ** 4;
    glass.sphereMix =
      morphStartMix + (morphTargetMix - morphStartMix) * easedProgress;
    morphing = progress < 1;
  };

  const setSphereMix = (value: number) => {
    const nextMix = Math.min(1, Math.max(0, value));
    if (nextMix === morphTargetMix) return;
    morphDirection = nextMix >= glass.sphereMix ? 1 : -1;
    morphStartMix = glass.sphereMix;
    morphTargetMix = nextMix;
    morphStartTime = performance.now();
    morphing = !!coreScene && !motionPaused;
    if (!morphing) glass.sphereMix = nextMix;
    requestDraw();
  };

  const setVitality = (value: number) => {
    vitalityTarget = Math.min(1, Math.max(0, value));
    if (!coreScene || motionPaused) vitalityCurrent = vitalityTarget;
    requestDraw();
  };

  const setTransition = (value: number) => {
    transitionTarget = Math.min(1, Math.max(0, value));
    if (!coreScene || motionPaused) transitionCurrent = transitionTarget;
    requestDraw();
  };

  const setForm = (value: number) => {
    formTarget = Math.min(1, Math.max(0, value));
    if (!coreScene || motionPaused) formCurrent = formTarget;
    requestDraw();
  };

  const setBehavior = (value: number) => {
    const nextIndex = Math.round(Math.min(7, Math.max(0, value)));
    if (nextIndex === behaviorTargetIndex) return;
    behaviorTargetIndex = nextIndex;
    behaviorStart = copyBehaviorWeights(behaviorCurrent);
    behaviorTarget = behaviorWeightsFor(nextIndex);

    behaviorTransitionStartTime = performance.now();
    behaviorTransitionActive = !!coreScene && !motionPaused;
    if (!behaviorTransitionActive) {
      behaviorCurrent = copyBehaviorWeights(behaviorTarget);
    }
    requestDraw();
  };

  const react = (kind: "recoil" | "celebrate") => {
    if (motionPaused) return;
    reactionDirection = kind === "recoil" ? -1 : 1;
    reactionDuration = kind === "recoil" ? 920 : 1220;
    reactionStartTime = performance.now();
    reactionValue = 0;
    reactionPhase = 0;
    requestDraw();
  };

  const animateCamera = () => {
    const lerp = Math.min(1, Math.max(0.001, cameraControls.mouseLerp));
    pointerCurrentX += (pointerTargetX - pointerCurrentX) * lerp;
    pointerCurrentY += (pointerTargetY - pointerCurrentY) * lerp;
    const remainingX = Math.abs(pointerTargetX - pointerCurrentX);
    const remainingY = Math.abs(pointerTargetY - pointerCurrentY);
    if (remainingX < 0.0001) pointerCurrentX = pointerTargetX;
    if (remainingY < 0.0001) pointerCurrentY = pointerTargetY;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (motionPaused || !isCanvasVisible) return;
    if (event.pointerType && event.pointerType !== "mouse") return;
    pointerTargetX = Math.min(
      1,
      Math.max(-1, (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1),
    );
    pointerTargetY = Math.min(
      1,
      Math.max(-1, (event.clientY / Math.max(window.innerHeight, 1)) * 2 - 1),
    );
    requestDraw();
  };

  const resetPointer = () => {
    pointerTargetX = 0;
    pointerTargetY = 0;
    requestDraw();
  };

  const onPointerOut = (event: PointerEvent) => {
    if (event.relatedTarget === null) resetPointer();
  };

  const setMotionPaused = (paused: boolean) => {
    if (paused === motionPaused) return;
    motionPaused = paused;
    if (motionPaused) {
      morphing = false;
      glass.sphereMix = morphTargetMix;
      vitalityCurrent = vitalityTarget;
      transitionCurrent = transitionTarget;
      formCurrent = formTarget;
      behaviorCurrent = copyBehaviorWeights(behaviorTarget);
      behaviorTransitionActive = false;
      reactionDuration = reactionValue = reactionPhase = 0;
      pointerTargetX = pointerCurrentX;
      pointerTargetY = pointerCurrentY;
    } else {
      orbEpoch = performance.now() - orbTime * 1000;
    }
    requestDraw();
  };

  const resize = (output: Surface, scene: HeroFractalScene) => {
    // Layout size is stable during CSS transforms. Read it only on resize
    // and keep the surface and multisampled target at the same resolution.
    const { clientWidth, clientHeight } = options.canvas;
    if (!clientWidth || !clientHeight) return false;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.round(clientWidth * dpr);
    const height = Math.round(clientHeight * dpr);
    if (width !== output.size[0] || height !== output.size[1]) {
      output.resize([width, height]);
      resizeHeroFractalScene(scene, output.size);
    }
    needsResize = false;
    return true;
  };

  const cameraMoving = () =>
    pointerTargetX !== pointerCurrentX || pointerTargetY !== pointerCurrentY;

  // A resize, a pointer move and a presence update can all arrive together.
  // Apply them before a single submission. With reduced motion, draw only
  // when something changes and leave the last full-detail frame in place.
  const render = (time: number) => {
    drawFrame = 0;
    if (disposed || !coreScene || !canvasSurface || !isCanvasVisible || document.hidden) {
      return;
    }
    try {
      if (needsResize && !resize(canvasSurface, coreScene)) return;
      if (!motionPaused) {
        if (morphing) animateSphereMorph(time);
        if (cameraMoving()) animateCamera();
        if (glass.sphereMix > 0) animateOrb(time);
      }
      drawHero();
      if (!motionPaused && (morphing || morphTargetMix > 0 || cameraMoving())) {
        requestDraw();
      }
    } catch (error) {
      fail(error);
    }
  };

  const requestDraw = () => {
    if (!drawFrame && !disposed && coreScene && isCanvasVisible && !document.hidden) {
      drawFrame = requestAnimationFrame(render);
    }
  };

  const updateVisibility = () => {
    if (!isCanvasVisible || document.hidden) {
      cancelAnimationFrame(drawFrame);
      drawFrame = 0;
    } else {
      requestDraw();
    }
  };

  const requestResize = () => {
    needsResize = true;
    requestDraw();
  };

  const onWindowResize = () => {
    if (window.devicePixelRatio === lastDpr) return;
    lastDpr = window.devicePixelRatio;
    requestResize();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(drawFrame);
    abort.abort();
    observer?.disconnect();
    visibilityObserver?.disconnect();
    window.removeEventListener("resize", onWindowResize);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerout", onPointerOut);
    window.removeEventListener("blur", resetPointer);
    document.removeEventListener("visibilitychange", updateVisibility);
    debugGui?.destroy();
    gpu?.dispose();
  };

  const fail = (error: unknown): never => {
    failureStarted = true;
    try {
      dispose();
    } catch {
      // A cleanup failure must not hide the rendering failure.
    }
    throw error;
  };

  const initialize = async () => {
    // Load the optional tuning UI in parallel with WebGPU initialization. It is
    // collapsed by default so the example remains unobstructed.
    const guiModulePromise = options.debugControls
      ? import("lil-gui")
      : undefined;
    const nextGpu = await init();
    if (disposed) {
      nextGpu.dispose();
      return;
    }
    gpu = nextGpu;
    canvasSurface = surface(gpu, options.canvas, {
      alphaMode: options.transparent ? "premultiplied" : "opaque",
      clearColor: options.transparent ? [0, 0, 0, 0] : HERO_LIGHT_CLEAR,
      dpr: [1, 2],
      autoResize: false,
    });
    const [loadedAssets, loadedScene] = await Promise.all([
      loadHeroGlassAssets(gpu, options.environment, abort.signal),
      createHeroFractalScene(
        gpu,
        canvasSurface,
        options.transparent ?? false,
        undefined,
        options.debugControls ? undefined : canvasSurface,
      ),
    ]);
    if (disposed) return;
    assets = loadedAssets;
    if (options.debugControls) {
      const { createHeroFractalDebugDraws } = await import(
        "./hero-fractal-debug-draws"
      );
      if (disposed) return;
      draws = await createHeroFractalDebugDraws(gpu, canvasSurface, abort.signal);
    }
    if (disposed) return;
    coreScene = loadedScene;
    observer = new ResizeObserver(requestResize);
    observer.observe(options.canvas);
    visibilityObserver = new IntersectionObserver(([entry]) => {
      isCanvasVisible = entry?.isIntersecting ?? false;
      updateVisibility();
    });
    visibilityObserver.observe(options.canvas);
    window.addEventListener("resize", onWindowResize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerout", onPointerOut);
    window.addEventListener("blur", resetPointer);
    document.addEventListener("visibilitychange", updateVisibility);
    render(performance.now());
    if (guiModulePromise) {
      const { default: GuiConstructor } = await guiModulePromise;
      if (disposed) return;
      debugGui = createMaterialDebugGui(
        GuiConstructor,
        options.canvas.parentElement ?? undefined,
        cameraControls,
        fractalMaterial,
        orbMaterial,
        glass,
        floorAo,
        debug,
        requestDraw,
      );
    }
  };

  const ready = initialize().catch((error: unknown) => {
    if (failureStarted) throw error;
    if (disposed) return;
    fail(error);
  });

  return {
    ready,
    setMotionPaused,
    setSphereMix,
    setVitality,
    setTransition,
    setForm,
    setBehavior,
    react,
    dispose,
  };
}
