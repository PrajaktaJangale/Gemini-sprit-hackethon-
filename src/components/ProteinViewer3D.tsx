import {useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {ChevronDown, ChevronUp, Crosshair, Eye, RotateCw, RotateCcw} from 'lucide-react';
import {getGeneArchitecture} from '../data/geneDomains';
import type {PlottedVariantPoint} from './GeneLollipopPlot';

interface ProteinViewer3DProps {
  selectedVariant: PlottedVariantPoint | null;
}

const _camTargetPos = new THREE.Vector3();
const _orbitTargetPos = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _tmpQuat = new THREE.Quaternion();
const _tmpMat = new THREE.Matrix4();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Generates a realistic 3D folded protein backbone spline (alpha-helices, beta-hairpin, active cleft)
 * deterministically seeded by gene symbol so each protein has a distinctive clinical silhouette.
 */
function buildFoldedBackbonePoints(geneSymbol: string, totalPoints = 180): THREE.Vector3[] {
  let seed = 0;
  for (let i = 0; i < geneSymbol.length; i += 1) {
    seed = (seed * 31 + geneSymbol.charCodeAt(i)) % 997;
  }
  const phaseA = (seed % 17) * 0.21;
  const phaseB = (seed % 11) * 0.33;

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < totalPoints; i += 1) {
    const t = i / (totalPoints - 1); // 0..1
    const theta = t * Math.PI * 6.5 + phaseA;

    // Combine globular fold envelope with local alpha-helical turns (high-freq coil)
    // and an accessible DNA/ligand binding cleft in the core domain (t ~ 0.3..0.75)
    const inCore = t >= 0.25 && t <= 0.78;
    const helixFreq = inCore ? 34 : 22;
    const helixAmp = inCore ? 0.36 : 0.24;

    const macroR = 1.65 + 0.72 * Math.sin(t * Math.PI * 2.4 + phaseB);
    const x =
      Math.cos(theta * 0.55) * macroR +
      Math.cos(t * helixFreq) * helixAmp;
    const y =
      (t - 0.5) * 3.1 +
      Math.sin(t * Math.PI * 3.0) * 0.68 +
      Math.sin(t * helixFreq) * helixAmp * 0.7;
    const z =
      Math.sin(theta * 0.55) * macroR * 0.85 +
      Math.cos(t * helixFreq + 1.2) * helixAmp;

    pts.push(new THREE.Vector3(x, y, z));
  }

  // Center around origin
  const center = new THREE.Vector3();
  for (const p of pts) center.add(p);
  center.divideScalar(pts.length);
  for (const p of pts) p.sub(center);
  return pts;
}

function tierHexColor(tierNumber: number): number {
  if (tierNumber >= 4) return 0xdc2626;
  if (tierNumber <= 2) return 0x059669;
  return 0xd97706;
}

export function ProteinViewer3D({selectedVariant}: ProteinViewer3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);
  const [showSurface, setShowSurface] = useState<boolean>(true);
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [dockExpanded, setDockExpanded] = useState<boolean>(true);
  const [cameraCommand, setCameraCommand] = useState<{
    mode: 'full' | 'mutation';
    seq: number;
  }>({mode: 'full', seq: 0});

  const arch = useMemo(
    () => getGeneArchitecture(selectedVariant?.gene || 'TP53'),
    [selectedVariant?.gene],
  );

  const mutationFraction = useMemo(() => {
    if (!selectedVariant) return 0.45;
    return Math.min(0.95, Math.max(0.05, selectedVariant.aaPosition / arch.lengthAa));
  }, [selectedVariant, arch.lengthAa]);

  // Refs synced into the WebGL loop without tearing down the canvas
  const stateRef = useRef({
    showSurface,
    autoSpin,
    cameraCommand,
  });
  stateRef.current = {showSurface, autoSpin, cameraCommand};

  const sceneApiRef = useRef<{
    setSurfaceVisible: (v: boolean) => void;
    triggerCamera: (mode: 'full' | 'mutation') => void;
    setSpin: (v: boolean) => void;
  } | null>(null);

  useEffect(() => {
    sceneApiRef.current?.setSurfaceVisible(showSurface);
  }, [showSurface]);

  useEffect(() => {
    sceneApiRef.current?.setSpin(autoSpin);
  }, [autoSpin]);

  useEffect(() => {
    if (cameraCommand.seq > 0) {
      sceneApiRef.current?.triggerCamera(cameraCommand.mode);
    }
  }, [cameraCommand]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(340, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);
    scene.fog = new THREE.FogExp2(0x0b1220, 0.045);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 1.35, 7.6);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Mandatory studio environment reflection map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Balanced 3-point warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xcbd5e1, 0x0f172a, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.9);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -5;
      keyLight.shadow.camera.right = 5;
      keyLight.shadow.camera.top = 5;
      keyLight.shadow.camera.bottom = -5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 1.15);
    rimLight.position.set(-6, 3, -5);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.6;
    controls.maxDistance = 14;
    controls.enablePan = false;
    controls.target.set(0, 0, 0);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];
    const hoverTargets: THREE.Object3D[] = [];

    // Grounding molecular pedestal + radial contact shadow
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sctx = shadowCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(128, 128, 10, 128, 128, 124);
      grad.addColorStop(0, 'rgba(37, 99, 235, 0.35)');
      grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.25)');
      grad.addColorStop(1, 'rgba(11, 18, 32, 0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 256, 256);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    shadowTex.colorSpace = THREE.SRGBColorSpace;
    textures.push(shadowTex);

    const contactPlaneGeo = new THREE.PlaneGeometry(7.2, 7.2);
    const contactPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.7,
    });
    geometries.push(contactPlaneGeo);
    materials.push(contactPlaneMat);
    const contactPlane = new THREE.Mesh(contactPlaneGeo, contactPlaneMat);
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = -2.45;
    scene.add(contactPlane);

    // Composite Protein Assembly Group
    const proteinGroup = new THREE.Group();
    scene.add(proteinGroup);

    const backbonePts = buildFoldedBackbonePoints(arch.symbol, 180);
    const fullCurve = new THREE.CatmullRomCurve3(backbonePts);

    // 1. Segmented domain ribbon tubes (different roughness/metalness per domain for depth)
    const domainColorForFrac = (frac: number): {color: string; name: string; isActive: boolean} => {
      const aa = Math.round(frac * arch.lengthAa);
      const found = arch.domains.find((d) => aa >= d.startAa && aa <= d.endAa);
      if (found) {
        return {
          color: found.color,
          name: `${found.name} (AA ${found.startAa}–${found.endAa})`,
          isActive: Boolean(found.isActiveSite),
        };
      }
      return {color: '#64748B', name: 'Polypeptide Linker Backbone', isActive: false};
    };

    const segmentCount = 12;
    for (let seg = 0; seg < segmentCount; seg += 1) {
      const f0 = seg / segmentCount;
      const f1 = (seg + 1) / segmentCount;
      const mid = (f0 + f1) / 2;
      const meta = domainColorForFrac(mid);

      const segPts: THREE.Vector3[] = [];
      const steps = 18;
      for (let k = 0; k <= steps; k += 1) {
        segPts.push(fullCurve.getPoint(f0 + ((f1 - f0) * k) / steps));
      }
      const segCurve = new THREE.CatmullRomCurve3(segPts);
      const tubeGeo = new THREE.TubeGeometry(segCurve, 28, meta.isActive ? 0.145 : 0.11, 14, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(meta.color),
        roughness: meta.isActive ? 0.25 : 0.55,
        metalness: meta.isActive ? 0.35 : 0.12,
      });
      geometries.push(tubeGeo);
      materials.push(tubeMat);

      const mesh = new THREE.Mesh(tubeGeo, tubeMat);
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = !isSoftwareGl;
      mesh.userData.label = meta.name;
      mesh.layers.enable(1);
      hoverTargets.push(mesh);
      proteinGroup.add(mesh);
    }

    // 2. Instanced residue backbone beads + hydrogen-bond struts (InstancedMesh > 20 items)
    const residueCount = 68;
    const beadGeo = new THREE.SphereGeometry(0.068, 12, 12);
    const beadMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.22,
      metalness: 0.45,
    });
    geometries.push(beadGeo);
    materials.push(beadMat);
    const residueInstanced = new THREE.InstancedMesh(beadGeo, beadMat, residueCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < residueCount; i += 1) {
      const frac = i / (residueCount - 1);
      const p = fullCurve.getPoint(frac);
      const tangent = fullCurve.getTangent(frac);
      _tmpDir.crossVectors(tangent, _upVec).normalize();
      dummy.position.copy(p).addScaledVector(_tmpDir, 0.15);
      const scale = 0.85 + ((i * 7) % 10) * 0.03;
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      residueInstanced.setMatrixAt(i, dummy.matrix);
      const meta = domainColorForFrac(frac);
      residueInstanced.setColorAt(i, new THREE.Color(meta.color).lerp(new THREE.Color(0xffffff), 0.35));
    }
    residueInstanced.instanceMatrix.needsUpdate = true;
    if (residueInstanced.instanceColor) residueInstanced.instanceColor.needsUpdate = true;
    residueInstanced.computeBoundingSphere();
    proteinGroup.add(residueInstanced);

    // 3. Translucent Binding-Pocket / Active-Domain Surface Envelope
    const mutPoint = fullCurve.getPoint(mutationFraction);
    const mutTangent = fullCurve.getTangent(mutationFraction);
    const pocketGeo = new THREE.IcosahedronGeometry(1.18, 2);
    const pocketMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b82f6,
      roughness: 0.18,
      metalness: 0.05,
      transparent: true,
      opacity: isSoftwareGl ? 0.16 : 0.18,
      depthWrite: false,
      wireframe: false,
    });
    geometries.push(pocketGeo);
    materials.push(pocketMat);
    const pocketMesh = new THREE.Mesh(pocketGeo, pocketMat);
    pocketMesh.position.copy(mutPoint).multiplyScalar(0.55);
    pocketMesh.renderOrder = 2;
    pocketMesh.visible = stateRef.current.showSurface;
    pocketMesh.userData.label = `${arch.symbol} Functional Binding Pocket Envelope`;
    pocketMesh.layers.enable(1);
    hoverTargets.push(pocketMesh);
    proteinGroup.add(pocketMesh);

    const pocketWireGeo = new THREE.EdgesGeometry(pocketGeo, 12);
    const pocketWireMat = new THREE.LineBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.22,
    });
    geometries.push(pocketWireGeo);
    materials.push(pocketWireMat);
    const pocketWire = new THREE.LineSegments(pocketWireGeo, pocketWireMat);
    pocketMesh.add(pocketWire);

    // 4. Composite Highlighted Mutation Residue Assembly (4 sub-parts in THREE.Group)
    const mutGroup = new THREE.Group();
    mutGroup.position.copy(mutPoint);
    const mutColor = tierHexColor(selectedVariant?.tierNumber ?? 5);

    const mutCoreGeo = new THREE.SphereGeometry(0.24, 24, 24);
    const mutCoreMat = new THREE.MeshStandardMaterial({
      color: mutColor,
      emissive: new THREE.Color(mutColor),
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.2,
    });
    geometries.push(mutCoreGeo);
    materials.push(mutCoreMat);
    const mutCore = new THREE.Mesh(mutCoreGeo, mutCoreMat);
    mutCore.userData.label = selectedVariant
      ? `Mutation ${selectedVariant.proteinLabel} (${selectedVariant.variant}) · ${selectedVariant.tierLabel}`
      : 'Highlighted Mutation Site';
    mutCore.layers.enable(1);
    hoverTargets.push(mutCore);
    mutGroup.add(mutCore);

    // Side-chain outward bond + terminal mutant atom cluster
    const outward = mutPoint.clone().normalize();
    if (outward.lengthSq() < 0.01) outward.set(0, 1, 0);
    const bondGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.52, 12);
    const bondMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.3,
      metalness: 0.6,
    });
    geometries.push(bondGeo);
    materials.push(bondMat);
    const bondMesh = new THREE.Mesh(bondGeo, bondMat);
    bondMesh.position.copy(outward).multiplyScalar(0.32);
    _tmpQuat.setFromUnitVectors(_upVec, outward);
    bondMesh.quaternion.copy(_tmpQuat);
    mutGroup.add(bondMesh);

    const tipGeo = new THREE.OctahedronGeometry(0.16, 1);
    const tipMat = new THREE.MeshStandardMaterial({
      color: 0xfef2f2,
      emissive: new THREE.Color(mutColor),
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.4,
    });
    geometries.push(tipGeo);
    materials.push(tipMat);
    const tipMesh = new THREE.Mesh(tipGeo, tipMat);
    tipMesh.position.copy(outward).multiplyScalar(0.62);
    tipMesh.userData.label = mutCore.userData.label;
    tipMesh.layers.enable(1);
    hoverTargets.push(tipMesh);
    mutGroup.add(tipMesh);

    // Precision equatorial inspection ring around mutation site
    const haloGeo = new THREE.TorusGeometry(0.42, 0.022, 12, 48);
    const haloMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: new THREE.Color(mutColor),
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.7,
    });
    geometries.push(haloGeo);
    materials.push(haloMat);
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    _tmpMat.lookAt(mutTangent, new THREE.Vector3(0, 0, 0), _upVec);
    haloMesh.quaternion.setFromRotationMatrix(_tmpMat);
    mutGroup.add(haloMesh);

    proteinGroup.add(mutGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Smooth camera transition targets
    let camTransitionActive = false;
    const defaultCamPos = new THREE.Vector3(0, 1.35, 7.6);
    const defaultTarget = new THREE.Vector3(0, 0, 0);

    const startCameraTransition = (mode: 'full' | 'mutation') => {
      if (mode === 'mutation') {
        proteinGroup.updateMatrixWorld(true);
        mutGroup.getWorldPosition(_orbitTargetPos);
        _tmpVec.copy(_orbitTargetPos).normalize();
        if (_tmpVec.lengthSq() < 0.01) _tmpVec.set(0, 0.3, 1);
        _camTargetPos.copy(_orbitTargetPos).addScaledVector(_tmpVec, 3.2);
        _camTargetPos.y += 0.55;
      } else {
        _orbitTargetPos.copy(defaultTarget);
        _camTargetPos.copy(defaultCamPos);
      }
      camTransitionActive = true;
      requestRender();
    };

    controls.addEventListener('start', () => {
      camTransitionActive = false;
    });

    // Software-WebGL-safe rendering scheduler
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let spinEnabled = stateRef.current.autoSpin && !isSoftwareGl;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const delta = Math.min(0.05, clock.getDelta());

        if (spinEnabled && !camTransitionActive) {
          proteinGroup.rotation.y += delta * 0.24;
          haloMesh.rotation.z += delta * 0.5;
        }

        if (camTransitionActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTargetPos.x, 6, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTargetPos.y, 6, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTargetPos.z, 6, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _orbitTargetPos.x, 6, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _orbitTargetPos.y, 6, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _orbitTargetPos.z, 6, delta);
          if (
            camera.position.distanceTo(_camTargetPos) < 0.03 &&
            controls.target.distanceTo(_orbitTargetPos) < 0.03
          ) {
            camTransitionActive = false;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || spinEnabled || camTransitionActive)) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', requestRender);

    // Throttled hover raycasting on layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let lastRaycast = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastRaycast < 60) return;
      lastRaycast = now;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hoverTargets, false);
      if (hits.length > 0 && typeof hits[0].object.userData.label === 'string') {
        setHoveredPart(hits[0].object.userData.label);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredPart(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !mountRef.current) return;
      const w = Math.max(300, mountRef.current.clientWidth);
      const h = Math.max(340, mountRef.current.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    sceneApiRef.current = {
      setSurfaceVisible: (v: boolean) => {
        pocketMesh.visible = v;
        requestRender();
      },
      triggerCamera: (mode: 'full' | 'mutation') => {
        startCameraTransition(mode);
      },
      setSpin: (v: boolean) => {
        spinEnabled = v && !isSoftwareGl;
        if (spinEnabled) {
          clock.getDelta();
          requestRender();
        }
      },
    };

    requestRender();

    return () => {
      disposed = true;
      sceneApiRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      controls.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, [arch, mutationFraction, selectedVariant]);

  return (
    <div className="border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            3D Protein Structure &amp; Mutation Viewer
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Drag to rotate · Scroll to zoom · Inspect mutation placement relative to functional binding domains.
          </p>
        </div>
        {selectedVariant && (
          <div className="font-mono text-xs text-slate-700 tabular-nums">
            <span className="font-semibold text-slate-900">{selectedVariant.gene}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="text-[#2563EB] font-medium">{selectedVariant.proteinLabel}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            <span>{selectedVariant.domainName}</span>
          </div>
        )}
      </div>

      {/* Viewport with minimal top-left spec header & collapsible bottom control dock */}
      <div className="relative h-[380px] w-full overflow-hidden bg-[#0B1220]">
        {/* Isolated WebGL canvas container */}
        <div ref={mountRef} className="h-full w-full" />

        {/* Minimal Top-Left Spec Overlay (solid rgba, zero backdrop-filter) */}
        <div className="pointer-events-none absolute left-4 top-3 max-w-sm border border-slate-700/80 bg-[#0F172A]/90 px-3 py-2 text-[11px] text-slate-200">
          <div className="font-mono font-semibold text-white">
            {arch.symbol} · {arch.uniprotId} ({arch.lengthAa} AA)
          </div>
          <div className="mt-0.5 truncate text-slate-300">
            {hoveredPart ||
              (selectedVariant
                ? `Highlighted: ${selectedVariant.proteinLabel} (${selectedVariant.tierLabel})`
                : 'Hover ribbon domains or mutation site to inspect')}
          </div>
        </div>

        {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center">
          <button
            type="button"
            onClick={() => setDockExpanded((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 border border-b-0 border-slate-700 bg-[#0F172A]/95 px-2.5 py-0.5 text-[10px] font-medium text-slate-300 hover:text-white"
          >
            {dockExpanded ? (
              <>
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
                Hide Controls
              </>
            ) : (
              <>
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
                Controls
              </>
            )}
          </button>

          {dockExpanded && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 border border-slate-700 bg-[#0F172A]/95 px-3 py-2 text-xs text-slate-200">
              <button
                type="button"
                onClick={() =>
                  setCameraCommand((c) => ({mode: 'mutation', seq: c.seq + 1}))
                }
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-blue-500/60 bg-[#2563EB] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
              >
                <Crosshair className="h-3 w-3" aria-hidden="true" />
                Focus Mutation
              </button>
              <button
                type="button"
                onClick={() => setCameraCommand((c) => ({mode: 'full', seq: c.seq + 1}))}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Full Protein
              </button>
              <button
                type="button"
                onClick={() => setShowSurface((v) => !v)}
                aria-pressed={showSurface}
                className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  showSurface
                    ? 'border-blue-400/70 bg-blue-950 text-blue-200'
                    : 'border-slate-600 bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                Pocket Mesh
              </button>
              <button
                type="button"
                onClick={() => setAutoSpin((v) => !v)}
                aria-pressed={autoSpin}
                className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  autoSpin
                    ? 'border-blue-400/70 bg-blue-950 text-blue-200'
                    : 'border-slate-600 bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <RotateCw className="h-3 w-3" aria-hidden="true" />
                {autoSpin ? 'Spin On' : 'Spin Off'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
