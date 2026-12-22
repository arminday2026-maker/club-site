// The 3D view of the Catapult Game, made with three.js.
// The game itself still works in flat "canvas" numbers (x to the right, y down).
// This file turns those numbers into a 3D VEX IQ field measured in centimetres.
import * as THREE from 'three';

export interface GameSizes {
	width: number; // game width in canvas pixels (the whole 8 ft field)
	ground: number; // canvas y of the floor
	pivot: { x: number; y: number }; // where the catapult arm turns
	arm: number; // arm length in canvas pixels
	hitRange: number; // how close counts as a hit, in canvas pixels
}

export interface GameState {
	armAngle: number; // degrees, like the flat game
	ball: { x: number; y: number } | null; // the flying bean bag, or null when it sits in the cup
	trail: { x: number; y: number }[];
	targetX: number;
	aimAngle: number | null; // shows the aim line when set
}

const FIELD_CM = 244; // VEX IQ field: 8 ft long
const FIELD_DEPTH_CM = 183; // and 6 ft wide
const TILE_CM = 30.5; // 1 ft foam tiles

const COLORS = {
	arena: 0x15171a,
	tile: 0xd4d7d6,
	seam: 0x2b2d30,
	wall: 0xb9bec3,
	beam: 0x1d1f22,
	pin: 0x2f9bd6,
	yellow: 0xf2c230,
	orange: 0xe09a20,
	red: 0xc0392b,
	blue: 0x1f5fae,
};

export function createCatapult3D(canvas: HTMLCanvasElement, sizes: GameSizes) {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.shadowMap.enabled = true;

	const cmPerPx = FIELD_CM / sizes.width;
	const X = (px: number) => px * cmPerPx - FIELD_CM / 2; // left/right on the field
	const H = (py: number) => (sizes.ground - py) * cmPerPx; // height above the floor

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(COLORS.arena);

	// Low and to the front, so even high throws (about 1 m up) stay in the picture.
	const camera = new THREE.PerspectiveCamera(40, 800 / 340, 1, 2000);
	camera.position.set(0, 88, 210);
	camera.lookAt(0, 30, -10);

	// Lights
	scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
	const sun = new THREE.DirectionalLight(0xffffff, 2.2);
	sun.position.set(-90, 220, 140);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 120, bottom: -120, near: 10, far: 600 });
	scene.add(sun);

	const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.7 });

	function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number) {
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color));
		mesh.position.set(x, y, z);
		mesh.castShadow = true;
		mesh.receiveShadow = true;
		return mesh;
	}

	// A flat text label (used for L1–L3 and the distance marks).
	function label(text: string, width: number, color = '#ffffff', background = 'rgba(0,0,0,0)') {
		const c = document.createElement('canvas');
		c.width = 256;
		c.height = 96;
		const g = c.getContext('2d') as CanvasRenderingContext2D;
		g.fillStyle = background;
		g.fillRect(0, 0, c.width, c.height);
		g.fillStyle = color;
		g.font = 'bold 64px Arial, Helvetica, sans-serif';
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		g.fillText(text, c.width / 2, c.height / 2);
		const texture = new THREE.CanvasTexture(c);
		texture.colorSpace = THREE.SRGBColorSpace;
		return new THREE.Mesh(
			new THREE.PlaneGeometry(width, (width * c.height) / c.width),
			new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
		);
	}

	// ----- The field -----
	const floor = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_CM, FIELD_DEPTH_CM), material(COLORS.tile));
	floor.rotation.x = -Math.PI / 2;
	floor.receiveShadow = true;
	scene.add(floor);

	// Dark seams between the 1 ft tiles
	const seams: number[] = [];
	for (let x = -FIELD_CM / 2 + TILE_CM; x < FIELD_CM / 2 - 1; x += TILE_CM) seams.push(x, 0.1, -FIELD_DEPTH_CM / 2, x, 0.1, FIELD_DEPTH_CM / 2);
	for (let z = -FIELD_DEPTH_CM / 2 + TILE_CM; z < FIELD_DEPTH_CM / 2 - 1; z += TILE_CM) seams.push(-FIELD_CM / 2, 0.1, z, FIELD_CM / 2, 0.1, z);
	const seamGeometry = new THREE.BufferGeometry();
	seamGeometry.setAttribute('position', new THREE.Float32BufferAttribute(seams, 3));
	scene.add(new THREE.LineSegments(seamGeometry, new THREE.LineBasicMaterial({ color: COLORS.seam })));

	// Perimeter walls
	const wallH = 6;
	scene.add(box(FIELD_CM + 4, wallH, 2, COLORS.wall, 0, wallH / 2, -FIELD_DEPTH_CM / 2 - 1));
	scene.add(box(FIELD_CM + 4, wallH, 2, COLORS.wall, 0, wallH / 2, FIELD_DEPTH_CM / 2 + 1));
	scene.add(box(2, wallH, FIELD_DEPTH_CM, COLORS.wall, -FIELD_CM / 2 - 1, wallH / 2, 0));
	scene.add(box(2, wallH, FIELD_DEPTH_CM, COLORS.wall, FIELD_CM / 2 + 1, wallH / 2, 0));

	// Pyramid Goals: 3 stacked levels, L1 at the bottom
	function pyramid(x: number, z: number, main: number, light: number) {
		const levelH = 8;
		[36, 27, 18].forEach((w, i) => {
			scene.add(box(w, levelH, w, i % 2 === 0 ? main : light, x, levelH * i + levelH / 2, z));
			const tag = label(`L${i + 1}`, 14);
			tag.position.set(x, levelH * i + levelH / 2, z + w / 2 + 0.05);
			scene.add(tag);
		});
	}
	pyramid(X(330), -40, COLORS.blue, 0x3b7fd1);
	pyramid(X(700), -40, 0xb3261e, 0xd6473d);

	// Yellow structure that robots drive under
	const postH = 29;
	for (const px of [455, 559]) {
		scene.add(box(5, 2, 5, 0x3a3d42, X(px), 1, -45));
		const post = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, postH, 16), material(COLORS.yellow));
		post.position.set(X(px), postH / 2, -45);
		post.castShadow = true;
		scene.add(post);
	}
	scene.add(box(X(559) - X(455) + 6, 3, 4, COLORS.yellow, (X(455) + X(559)) / 2, postH + 1, -45));

	// Bean bags lying on the field
	function beanBag(color: number) {
		return box(6, 2.4, 6, color, 0, 1.2, 0);
	}
	for (const [px, z, color] of [
		[190, 30, 0xd6473d],
		[210, 38, 0x3b7fd1],
		[420, -12, COLORS.yellow],
		[600, 42, 0xd6473d],
		[770, -8, 0x3b7fd1],
	] as const) {
		const bag = beanBag(color);
		bag.position.set(X(px), 1.2, z);
		bag.rotation.y = px / 50;
		scene.add(bag);
	}

	// Distance marks in front of the throw line (real centimetres from the robot)
	for (let cm = 50; sizes.pivot.x + cm / cmPerPx < sizes.width - 8; cm += 50) {
		const x = X(sizes.pivot.x) + cm;
		scene.add(box(0.6, 0.3, 6, COLORS.seam, x, 0.15, 14));
		const tag = label(`${cm} cm`, 24, '#222222');
		tag.rotation.x = -Math.PI / 2;
		tag.position.set(x, 0.2, 26);
		scene.add(tag);
	}

	// ----- The target -----
	const target = new THREE.Group();
	const hit = sizes.hitRange * cmPerPx;
	const ring = (inner: number, outer: number, color: number, y: number) => {
		const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 40), new THREE.MeshStandardMaterial({ color }));
		mesh.rotation.x = -Math.PI / 2;
		mesh.position.y = y;
		mesh.receiveShadow = true;
		return mesh;
	};
	target.add(ring(0, hit, COLORS.orange, 0.15), ring(hit * 0.35, hit * 0.65, 0x111111, 0.2));
	const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 16, 8), material(0xaaaaaa));
	pole.position.set(0, 8, -hit);
	target.add(pole);
	const flag = new THREE.Mesh(
		new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 16, -hit), new THREE.Vector3(7, 13.5, -hit), new THREE.Vector3(0, 11, -hit)]),
		new THREE.MeshBasicMaterial({ color: COLORS.orange, side: THREE.DoubleSide }),
	);
	target.add(flag);
	scene.add(target);

	// ----- The robot (XG-style VEX IQ catapult, about 45 cm long) -----
	const robot = new THREE.Group();
	robot.position.set(X(sizes.pivot.x), 0, 0);
	scene.add(robot);
	const pivotH = H(sizes.pivot.y);
	const armLength = sizes.arm * cmPerPx;

	// A beam between two points, with blue pins along it
	function beam(from: THREE.Vector3, to: THREE.Vector3, thick: number, parent: THREE.Object3D) {
		const length = from.distanceTo(to);
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, thick, thick), material(COLORS.beam));
		mesh.position.copy(from).add(to).multiplyScalar(0.5);
		mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), to.clone().sub(from).normalize());
		mesh.castShadow = true;
		parent.add(mesh);
		const pins = Math.floor(length / 3.5);
		for (let i = 1; i < pins; i++) {
			const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, thick + 0.3, 8), material(COLORS.pin));
			pin.rotation.x = Math.PI / 2;
			pin.position.set(-length / 2 + (i * length) / pins, 0, 0);
			mesh.add(pin);
		}
		return mesh;
	}

	const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
	// Drive base and wheels
	robot.add(box(44, 4, 24, 0x2b2e33, -4, 8, 0));
	for (const z of [-12.5, 12.5]) {
		beam(v(-26, 8, z), v(18, 8, z), 2.2, robot);
		for (const x of [-21, -4, 13]) {
			const wheel = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 2.4, 24), material(0x111111));
			wheel.rotation.x = Math.PI / 2;
			wheel.position.set(x, 4, z + Math.sign(z) * 1.6);
			wheel.castShadow = true;
			robot.add(wheel);
			const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.6, 12), material(0x7d848c));
			hub.rotation.x = Math.PI / 2;
			hub.position.copy(wheel.position);
			robot.add(hub);
		}
	}
	// Brain with its blue screen
	robot.add(box(11, 7, 9, 0xe6e6e6, -20, 13.5, 0));
	const screen = box(6, 0.2, 4, COLORS.pin, -20, 17.1, 0);
	robot.add(screen);
	// Tall tower (an A-frame on each side) holding the arm axle
	for (const z of [-7, 7]) {
		beam(v(-8, 10, z), v(0, pivotH, z), 1.8, robot);
		beam(v(8, 10, z), v(0, pivotH, z), 1.8, robot);
	}
	const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 18, 10), material(0x7d848c));
	axle.rotation.x = Math.PI / 2;
	axle.position.set(0, pivotH, 0);
	robot.add(axle);

	// The throwing arm turns around the axle
	const arm = new THREE.Group();
	arm.position.set(0, pivotH, 0);
	robot.add(arm);
	beam(v(-armLength * 0.5, 0, 0), v(armLength, 0, 0), 2.2, arm);
	arm.add(box(5, 1, 6, 0x2b2e33, armLength, 1.2, 0)); // the cup

	// Red rubber bands from the front of the base to the arm
	const bandMaterial = new THREE.LineBasicMaterial({ color: COLORS.red });
	const bands = [-3, 3].map((z) => {
		const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([v(16, 10, z), v(0, 0, z)]), bandMaterial);
		robot.add(line);
		return line;
	});

	// ----- The bean bag, its trail and the aim line -----
	const bag = beanBag(COLORS.yellow);
	scene.add(bag);

	const maxTrail = 400;
	const trailGeometry = new THREE.BufferGeometry();
	trailGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxTrail * 3), 3));
	const trail = new THREE.Points(trailGeometry, new THREE.PointsMaterial({ color: COLORS.orange, size: 1.6 }));
	scene.add(trail);

	const aim = new THREE.Line(
		new THREE.BufferGeometry().setFromPoints([v(0, 0, 0), v(1, 1, 0)]),
		new THREE.LineDashedMaterial({ color: COLORS.orange, dashSize: 2, gapSize: 2 }),
	);
	scene.add(aim);

	function resize() {
		const width = canvas.clientWidth || 800;
		const height = Math.round((width * 340) / 800);
		if (canvas.width !== Math.round(width * renderer.getPixelRatio())) renderer.setSize(width, height, false);
	}

	function render(state: GameState) {
		resize();
		target.position.set(X(state.targetX), 0, 0);

		const angle = (state.armAngle * Math.PI) / 180;
		arm.rotation.z = angle;
		const tipLocal = v(Math.cos(angle) * armLength, Math.sin(angle) * armLength, 0);
		const bandEnd = tipLocal.clone().multiplyScalar(0.5).add(v(0, pivotH, 0));
		bands.forEach((line, i) => {
			line.geometry.setFromPoints([v(16, 10, i === 0 ? -3 : 3), v(bandEnd.x, bandEnd.y, i === 0 ? -3 : 3)]);
		});

		if (state.ball) {
			bag.position.set(X(state.ball.x), Math.max(1.2, H(state.ball.y)), 0);
			bag.rotation.z += 0.15;
		} else {
			bag.position.set(robot.position.x + tipLocal.x, pivotH + tipLocal.y + 2.4, 0);
			bag.rotation.z = angle;
		}

		const positions = trailGeometry.getAttribute('position') as THREE.BufferAttribute;
		const points = state.trail.slice(-maxTrail);
		points.forEach((p, i) => positions.setXYZ(i, X(p.x), Math.max(0.5, H(p.y)), 0));
		positions.needsUpdate = true;
		trailGeometry.setDrawRange(0, points.length);

		aim.visible = state.aimAngle !== null;
		if (state.aimAngle !== null) {
			const a = (state.aimAngle * Math.PI) / 180;
			const start = v(robot.position.x + Math.cos(a) * armLength, pivotH + Math.sin(a) * armLength, 0);
			aim.geometry.setFromPoints([start, start.clone().add(v(Math.cos(a) * 20, Math.sin(a) * 20, 0))]);
			aim.computeLineDistances();
		}

		renderer.render(scene, camera);
	}

	return { render };
}
