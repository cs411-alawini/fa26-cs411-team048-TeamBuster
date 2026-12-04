// globe.js - the "3D Globe" tab (our creative component)
//
// What it does:
//   - draws the Earth with three.js (a 3D library loaded from a CDN, nothing to install)
//   - loads every object ONCE from GET /api/globe (the globeObjects query in queries.js)
//   - draws each object as a dot circling the Earth at its altitude and inclination
//   - the year slider only shows what was in orbit that year, and the altitude
//     sliders + type checkboxes narrow it down more
//   - click a dot to see what it is (and add it to your watchlist)
//
// How the dots are placed:
//   We don't have live positions (that needs tracking data we don't store), so each
//   object gets a circular orbit: radius = Earth + the average of its perigee and apogee,
//   tilted by its inclination. Where on that circle it starts, and which way the orbit
//   is turned, are picked from its JCAT, so the same object always shows up in the same
//   place. Speed comes from Kepler's law, so low objects zip around and GEO ones barely move.
//
// Speed trick:
//   Moving ~70,000 dots with JavaScript every frame would be slow, so the moving AND the
//   hiding/showing happen on the graphics card, in the "shaders" (small GPU programs) below.
//   The sliders just change a few numbers ("uniforms") the shader reads every frame.
//   JavaScript only does the same check once per slider change, to count what's shown and
//   to know which dots can be clicked.
//
// Everything is wrapped in (function () { ... })() so the names in here can't clash with
// the other scripts (search.js already has a function called search, for example).

(function () {
  // ---------------- settings ----------------

  // Earth picture (wrapped around the sphere). If it can't load, the Earth is plain blue.
  const EARTH_TEXTURE = 'https://unpkg.com/three-globe@2.41.12/example/img/earth-blue-marble.jpg';

  const EARTH_RADIUS_KM = 6371;     // 1 unit in the 3D scene = 1 Earth radius
  const MU = 398600.4418;           // Earth's gravity constant (km^3/s^2), for orbit speed
  const TIME_SCALE = 300;           // 1 real second = 300 orbit seconds (ISS laps in ~18 s)
  const EARTH_SPIN = (TIME_SCALE * 2 * Math.PI) / 86164; // Earth turns once a day, same time scale

  const FIRST_YEAR = 1957;          // Sputnik 1
  const THIS_YEAR = new Date().getFullYear();

  // the altitude sliders are logarithmic, so 300 km and 300,000 km both fit on one slider
  const ALT_LOW = 100;              // km at the left end
  const ALT_HIGH = 400000;          // km at the right end (about the Moon's distance)
  const SLIDER_STEPS = 1000;        // the sliders go 0..1000

  // dot colors by object type. GCAT's Type column starts with a letter:
  // P = payload, R = rocket stage, D = debris, C = component. Anything else = Other.
  const TYPES = [
    { code: 'P', label: 'Payloads (satellites)', color: '#4fc3f7' },
    { code: 'R', label: 'Rocket bodies', color: '#ffb74d' },
    { code: 'D', label: 'Debris', color: '#ef5350' },
    { code: 'C', label: 'Components', color: '#ba68c8' },
    { code: '?', label: 'Other', color: '#cfcfcf' },
  ];

  // altitude preset buttons: [from km, to km]
  const PRESETS = {
    all: [-Infinity, Infinity],
    leo: [-Infinity, 2000],   // low Earth orbit
    meo: [2000, 35000],       // medium Earth orbit (GPS etc.)
    geo: [35000, 36600],      // geostationary belt (~35,786 km)
    high: [36600, Infinity],  // beyond GEO
  };

  // ---------------- page elements ----------------

  const $ = (id) => document.getElementById(id);
  const view = $('globe-view');
  const message = $('globe-message');
  const yearSlider = $('globe-year');
  const yearLabel = $('globe-year-label');
  const playButton = $('globe-play');
  const altMinSlider = $('globe-alt-min');
  const altMaxSlider = $('globe-alt-max');
  const altMinLabel = $('globe-alt-min-label');
  const altMaxLabel = $('globe-alt-max-label');
  const countLabel = $('globe-count');
  const overlayYear = $('globe-overlay-year');
  const overlayCount = $('globe-overlay-count');
  const typeList = $('globe-types');
  const spinBox = $('globe-spin');
  const findForm = $('globe-find-form');
  const findInput = $('globe-find-input');
  const infoEmpty = $('globe-info-empty');
  const infoList = $('globe-info');
  const addButton = $('globe-add');

  // ---------------- state ----------------

  let THREE = null;          // the three.js library, once it's loaded
  let renderer, scene, camera, controls, earth, points, marker, orbitLine;
  let started = false;       // has the 3D scene been set up?
  let running = false;       // is the animation loop going? (only while the tab is open)
  let loading = false;       // is /api/globe being fetched right now?
  let simTime = 0;           // seconds of animation so far (stops when "Animate orbits" is off)
  let lastFrame = 0;
  let playTimer = null;      // the Play button's timer

  let objects = [];                  // one entry per drawable object (see parseRows)
  let visible = new Uint8Array(0);   // visible[i] = 1 if objects[i] passes the filters
  let selected = null;               // the clicked object, or null

  const filters = {
    year: THIS_YEAR,
    minAlt: -Infinity,
    maxAlt: Infinity,
    typeOn: TYPES.map(() => true),
  };

  // ---------------- small helpers ----------------

  // pulls a 4-digit year out of whatever the query returns:
  // 1990, "1990", "1990-04-24T05:00:00.000Z" (a DATE column) and "1990 Apr 24" all give 1990
  function toYear(value) {
    if (value === null || value === undefined || value === '') return null;
    const match = String(value).match(/\d{4}/);
    if (!match) return null;
    const year = Number(match[0]);
    return year >= 1900 && year <= 2200 ? year : null;
  }

  function toNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  // turns a string into a number from 0 to 1 that's always the same for that string
  // (so each object's random-looking starting spot never changes)
  function hash01(text, salt) {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  function km(value) {
    if (value === null || value === undefined) return '—';
    return `${Math.round(value).toLocaleString()} km`;
  }

  function sliderToAlt(v) {
    return ALT_LOW * Math.pow(ALT_HIGH / ALT_LOW, v / SLIDER_STEPS);
  }

  function altToSlider(alt) {
    if (alt <= ALT_LOW) return 0;
    if (alt >= ALT_HIGH) return SLIDER_STEPS;
    return Math.round((SLIDER_STEPS * Math.log(alt / ALT_LOW)) / Math.log(ALT_HIGH / ALT_LOW));
  }

  // how long one lap takes in real life, e.g. "92 min" or "23.9 hours"
  function formatPeriod(o) {
    const seconds = (2 * Math.PI) / (o.speed / TIME_SCALE);
    const minutes = seconds / 60;
    if (minutes < 120) return `${Math.round(minutes)} min`;
    if (minutes < 60 * 48) return `${(minutes / 60).toFixed(1)} hours`;
    return `${(minutes / 1440).toFixed(1)} days`;
  }

  // ---------------- turning query rows into orbits ----------------

  // rows from /api/globe -> objects we can draw.
  // rows with no launch year or no perigee/apogee can't be placed, so they're skipped.
  function parseRows(rows) {
    const list = [];
    let skipped = 0;

    for (const row of rows) {
      const launchYear = toYear(row.LaunchYear);
      let perigee = toNumber(row.Perigee);
      let apogee = toNumber(row.Apogee);
      if (perigee === null) perigee = apogee;
      if (apogee === null) apogee = perigee;
      if (launchYear === null || perigee === null) {
        skipped++;
        continue;
      }

      const altitude = (perigee + apogee) / 2;      // average height above the ground
      const drawAltitude = Math.max(altitude, 80);   // never draw anything inside the Earth
      const orbitRadiusKm = EARTH_RADIUS_KM + drawAltitude;
      const jcat = String(row.JCAT ?? '');

      const typeCode = String(row.Type ?? '').trim().charAt(0).toUpperCase();
      let typeIndex = TYPES.findIndex((t) => t.code === typeCode);
      if (typeIndex < 0) typeIndex = TYPES.length - 1; // "Other"

      list.push({
        index: list.length,
        row,                                          // the original row, for the info box
        jcat,
        name: String(row.Name ?? ''),
        launchYear,
        decayYear: toYear(row.DecayYear),             // null = still up
        perigee,
        apogee,
        altitude,
        typeIndex,
        radius: orbitRadiusKm / EARTH_RADIUS_KM,      // in Earth radii
        inc: ((toNumber(row.Inc) ?? 0) * Math.PI) / 180,
        raan: hash01(jcat, 1) * 2 * Math.PI,          // which way the orbit is turned
        phase: hash01(jcat, 2) * 2 * Math.PI,         // where on the orbit it starts
        speed: TIME_SCALE * Math.sqrt(MU / orbitRadiusKm ** 3), // radians per real second
      });
    }
    return { list, skipped };
  }

  // where object o is when it's at angle u along its orbit.
  // (the vertex shader below does the exact same math on the GPU)
  function orbitPosition(o, u, target) {
    const cu = Math.cos(u), su = Math.sin(u);
    const ci = Math.cos(o.inc), si = Math.sin(o.inc);
    const cO = Math.cos(o.raan), sO = Math.sin(o.raan);
    // standard orbit formula (z = north), then swapped to three.js axes (y = north)
    return target.set(
      o.radius * (cO * cu - sO * su * ci),
      o.radius * (su * si),
      -o.radius * (sO * cu + cO * su * ci)
    );
  }

  function currentPosition(o, target) {
    return orbitPosition(o, o.phase + o.speed * simTime, target);
  }

  // ---------------- filters ----------------

  // in orbit during the chosen year, and inside the altitude range?
  function inYearAndAltitude(o) {
    return (
      o.launchYear <= filters.year &&
      (o.decayYear === null || o.decayYear >= filters.year) &&
      o.altitude >= filters.minAlt &&
      o.altitude <= filters.maxAlt
    );
  }

  // runs whenever a slider or checkbox changes
  function applyFilters() {
    const typeCounts = TYPES.map(() => 0);
    let shown = 0;
    for (let i = 0; i < objects.length; i++) {
      const o = objects[i];
      const ok = inYearAndAltitude(o);
      if (ok) typeCounts[o.typeIndex]++;
      visible[i] = ok && filters.typeOn[o.typeIndex] ? 1 : 0;
      shown += visible[i];
    }

    // hand the new filter values to the shader (it hides the dots itself)
    if (points) {
      const u = points.material.uniforms;
      u.uYear.value = filters.year;
      u.uMinAlt.value = Number.isFinite(filters.minAlt) ? filters.minAlt : -1e12;
      u.uMaxAlt.value = Number.isFinite(filters.maxAlt) ? filters.maxAlt : 1e12;
      u.uTypeOn.value = filters.typeOn.map((on) => (on ? 1 : 0));
    }

    // labels
    yearLabel.textContent = filters.year;
    overlayYear.textContent = filters.year;
    altMinLabel.textContent = Number.isFinite(filters.minAlt) ? km(filters.minAlt) : 'ground';
    altMaxLabel.textContent = Number.isFinite(filters.maxAlt) ? km(filters.maxAlt) : 'no limit';
    TYPES.forEach((t, i) => {
      t.countEl.textContent = objects.length ? typeCounts[i].toLocaleString() : '';
    });
    if (objects.length) {
      overlayCount.textContent = `${shown.toLocaleString()} objects shown`;
      countLabel.textContent =
        `Showing ${shown.toLocaleString()} of ${objects.length.toLocaleString()} objects ` +
        `(in orbit during ${filters.year}, average altitude ${altMinLabel.textContent} to ${altMaxLabel.textContent}).`;
    }

    // the selected object might have just been filtered out
    if (selected && marker) {
      const show = visible[selected.index] === 1;
      marker.visible = show;
      orbitLine.visible = show;
    }
  }

  function setYear(year) {
    filters.year = Math.min(THIS_YEAR, Math.max(FIRST_YEAR, year));
    yearSlider.value = filters.year;
    applyFilters();
  }

  function setAltitudeRange(min, max) {
    filters.minAlt = min;
    filters.maxAlt = max;
    altMinSlider.value = Number.isFinite(min) ? altToSlider(min) : 0;
    altMaxSlider.value = Number.isFinite(max) ? altToSlider(max) : SLIDER_STEPS;
    applyFilters();
  }

  // slider ends mean "no limit"; anything in between is a real km value
  function readAltitudeSliders() {
    const a = Number(altMinSlider.value);
    const b = Number(altMaxSlider.value);
    filters.minAlt = a === 0 ? -Infinity : sliderToAlt(a);
    filters.maxAlt = b === SLIDER_STEPS ? Infinity : sliderToAlt(b);
    applyFilters();
  }

  // ---------------- Play button (steps through the years) ----------------

  function stopPlaying() {
    clearInterval(playTimer);
    playTimer = null;
    playButton.textContent = '▶ Play';
  }

  function togglePlay() {
    if (playTimer) {
      stopPlaying();
      return;
    }
    if (filters.year >= THIS_YEAR) setYear(FIRST_YEAR);
    playButton.textContent = '❚❚ Pause';
    playTimer = setInterval(() => {
      if (filters.year >= THIS_YEAR) stopPlaying();
      else setYear(filters.year + 1);
    }, 400);
  }

  // ---------------- 3D scene ----------------

  // GPU program 1 (vertex shader): runs once per dot, every frame.
  // Works out where the dot is right now, or hides it if it doesn't pass the filters.
  const VERTEX_SHADER = `
    uniform float uTime;
    uniform float uYear;
    uniform float uMinAlt;
    uniform float uMaxAlt;
    uniform float uSize;
    uniform float uPixelRatio;
    uniform float uTypeOn[${TYPES.length}];
    uniform vec3 uColors[${TYPES.length}];

    attribute vec4 aOrbit;   // radius, inclination, raan, starting angle
    attribute float aSpeed;  // radians per second
    attribute vec3 aInfo;    // launch year, decay year (9999 = still up), altitude km
    attribute float aType;   // index into TYPES

    varying vec3 vColor;

    void main() {
      int t = int(aType + 0.5);
      float typeOn = 0.0;
      vColor = vec3(1.0);
      for (int i = 0; i < ${TYPES.length}; i++) {
        if (i == t) { typeOn = uTypeOn[i]; vColor = uColors[i]; }
      }

      bool show = typeOn > 0.5
        && aInfo.x <= uYear && aInfo.y >= uYear
        && aInfo.z >= uMinAlt && aInfo.z <= uMaxAlt;

      if (!show) {
        // put it outside the screen with size 0 = hidden
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        return;
      }

      float u = aOrbit.w + aSpeed * uTime;
      float r = aOrbit.x;
      float cu = cos(u), su = sin(u);
      float ci = cos(aOrbit.y), si = sin(aOrbit.y);
      float cO = cos(aOrbit.z), sO = sin(aOrbit.z);
      vec3 p = r * vec3(cO * cu - sO * su * ci, su * si, -(sO * cu + cO * su * ci));

      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      // dots get a bit bigger when you zoom in
      gl_PointSize = uSize * uPixelRatio * clamp(4.0 / -mv.z, 0.7, 2.5);
    }
  `;

  // GPU program 2 (fragment shader): colors each pixel of a dot, making it round and soft.
  const FRAGMENT_SHADER = `
    varying vec3 vColor;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      gl_FragColor = vec4(vColor, smoothstep(0.5, 0.15, d));
    }
  `;

  // first time the tab is opened: load three.js, build the scene, then load the data
  async function startGlobe() {
    started = true;
    showMessage(message, 'Loading the 3D library…');
    let OrbitControls;
    try {
      // "three" is mapped to the CDN by the <script type="importmap"> in index.html
      THREE = await import('three');
      ({ OrbitControls } = await import('three/addons/controls/OrbitControls.js'));
    } catch (err) {
      started = false; // try again next time the tab is opened
      showMessage(message, `Couldn't load three.js from the internet (${err.message}). The globe needs an internet connection.`, 'error');
      return;
    }

    try {
      buildScene(OrbitControls);
    } catch (err) {
      showMessage(message, `Couldn't start 3D graphics (WebGL) in this browser: ${err.message}`, 'error');
      return;
    }
    startLoop();
    await loadObjects();
  }

  function buildScene(OrbitControls) {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    view.prepend(renderer.domElement); // before the overlay so the overlay stays on top

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 1, 0.01, 4000);
    camera.position.set(0, 1.3, 4.3);

    // mouse controls: drag = rotate, scroll = zoom
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1.2;
    controls.maxDistance = 200;

    // the Earth: plain blue until the picture loads
    const earthMaterial = new THREE.MeshBasicMaterial({ color: 0x1d4e89 });
    earth = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 64), earthMaterial);
    scene.add(earth);
    new THREE.TextureLoader().load(EARTH_TEXTURE, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      earthMaterial.map = texture;
      earthMaterial.color.set(0xffffff);
      earthMaterial.needsUpdate = true;
    });

    scene.add(makeAtmosphere());
    scene.add(makeStars());

    // ring around the selected object + a line showing its orbit
    marker = makeMarker();
    scene.add(marker);
    orbitLine = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })
    );
    orbitLine.visible = false;
    scene.add(orbitLine);

    // keep the canvas the same size as its box
    resize();
    new ResizeObserver(resize).observe(view);

    // a click (not a drag) selects the nearest dot
    let downX = 0, downY = 0;
    renderer.domElement.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
    });
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 5) pickAt(e);
    });
  }

  // soft blue glow around the edge of the Earth
  function makeAtmosphere() {
    const material = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vToCamera;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vToCamera = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vToCamera;
        void main() {
          float d = clamp(-dot(vNormal, vToCamera) / 0.45, 0.0, 1.0);
          gl_FragColor = vec4(0.35, 0.65, 1.0, 1.0) * d * d * 0.7;
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    return new THREE.Mesh(new THREE.SphereGeometry(1.12, 64, 64), material);
  }

  // random background stars, far away
  function makeStars() {
    const count = 3000;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const y = Math.random() * 2 - 1;
      const angle = Math.random() * 2 * Math.PI;
      const ring = Math.sqrt(1 - y * y);
      positions.set([1500 * ring * Math.cos(angle), 1500 * y, 1500 * ring * Math.sin(angle)], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, transparent: true, opacity: 0.6 })
    );
  }

  // white ring drawn on a small canvas, used as the "selected" marker
  function makeMarker() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(32, 32, 24, 0, Math.PI * 2);
    ctx.stroke();
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(canvas),
        sizeAttenuation: false, // same size on screen no matter the zoom
        depthTest: false,       // still visible when the object goes behind the Earth
        transparent: true,
      })
    );
    sprite.scale.set(0.05, 0.05, 1);
    sprite.renderOrder = 2;
    sprite.visible = false;
    return sprite;
  }

  // one big "Points" object for all the dots. Each dot gets its orbit numbers as
  // attributes; the vertex shader above turns them into a position every frame.
  function buildPoints() {
    if (points) {
      scene.remove(points);
      points.geometry.dispose();
      points.material.dispose();
    }

    const n = objects.length;
    const orbit = new Float32Array(n * 4);
    const speed = new Float32Array(n);
    const info = new Float32Array(n * 3);
    const type = new Float32Array(n);
    objects.forEach((o, i) => {
      orbit.set([o.radius, o.inc, o.raan, o.phase], i * 4);
      speed[i] = o.speed;
      info.set([o.launchYear, o.decayYear ?? 9999, o.altitude], i * 3);
      type[i] = o.typeIndex;
    });

    const geometry = new THREE.BufferGeometry();
    // three.js needs a "position" attribute to know how many dots there are.
    // the real positions are worked out in the shader, so this is just zeros.
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4));
    geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geometry.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
    geometry.setAttribute('aType', new THREE.BufferAttribute(type, 1));

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: simTime },
        uYear: { value: filters.year },
        uMinAlt: { value: -1e12 },
        uMaxAlt: { value: 1e12 },
        uSize: { value: 2.2 },
        uPixelRatio: { value: renderer.getPixelRatio() },
        uTypeOn: { value: TYPES.map(() => 1) },
        uColors: { value: TYPES.map((t) => new THREE.Color(t.color)) },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });

    points = new THREE.Points(geometry, material);
    points.frustumCulled = false; // the zero positions would confuse three.js's culling
    scene.add(points);
  }

  function resize() {
    const width = view.clientWidth;
    const height = view.clientHeight;
    if (!width || !height) return; // tab is hidden
    renderer.setSize(width, height, false); // CSS already sizes the canvas
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  // ---------------- animation loop ----------------

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);

    const dt = Math.min((now - lastFrame) / 1000, 0.1); // seconds since last frame
    lastFrame = now;
    if (spinBox.checked) simTime += dt;

    earth.rotation.y = simTime * EARTH_SPIN;
    if (points) points.material.uniforms.uTime.value = simTime;
    if (selected && marker.visible) currentPosition(selected, marker.position);

    controls.update();
    renderer.render(scene, camera);
  }

  function startLoop() {
    if (running || !renderer) return;
    running = true;
    lastFrame = performance.now();
    resize(); // the box may have changed size while the tab was hidden
    requestAnimationFrame(frame);
  }

  function stopLoop() {
    running = false;
  }

  // ---------------- loading the objects ----------------

  async function loadObjects() {
    if (loading) return;
    loading = true;
    showMessage(message, 'Loading objects from the database… (can take a few seconds)');
    try {
      const rows = await api('/api/globe');
      const { list, skipped } = parseRows(rows);
      objects = list;
      visible = new Uint8Array(objects.length);
      buildPoints();
      applyFilters();
      let text = `Loaded ${list.length.toLocaleString()} objects.`;
      if (skipped) text += ` (${skipped.toLocaleString()} skipped: no launch year or orbit data.)`;
      showMessage(message, text, 'ok');
    } catch (err) {
      // e.g. 501 "Not built yet" until the globeObjects query is written
      showMessage(message, err.message, 'error');
    } finally {
      loading = false;
    }
  }

  // ---------------- clicking a dot ----------------

  // true if the Earth is between the camera and point p
  function behindEarth(p, cam) {
    const dx = p.x - cam.x, dy = p.y - cam.y, dz = p.z - cam.z;
    const distance = Math.hypot(dx, dy, dz);
    const b = (cam.x * dx + cam.y * dy + cam.z * dz) / distance;
    const disc = b * b - (cam.lengthSq() - 1); // Earth radius is 1
    if (disc <= 0) return false;
    const hit = -b - Math.sqrt(disc);
    return hit > 0 && hit < distance;
  }

  // find the visible dot closest to where the mouse clicked (within 12 pixels)
  function pickAt(event) {
    if (!objects.length) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;
    const p = new THREE.Vector3();
    let best = -1;
    let bestDistance = 12;

    for (let i = 0; i < objects.length; i++) {
      if (!visible[i]) continue;
      currentPosition(objects[i], p);
      if (behindEarth(p, camera.position)) continue;
      p.project(camera); // 3D -> screen (-1..1)
      if (p.z > 1) continue; // behind the camera
      const x = ((p.x + 1) / 2) * rect.width;
      const y = ((1 - p.y) / 2) * rect.height;
      const d = Math.hypot(x - mouseX, y - mouseY);
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    }

    if (best >= 0) select(objects[best]);
    else clearSelection();
  }

  function clearSelection() {
    selected = null;
    marker.visible = false;
    orbitLine.visible = false;
    infoList.hidden = true;
    addButton.hidden = true;
    infoEmpty.hidden = false;
  }

  function select(o) {
    selected = o;

    // info box (textContent only, never innerHTML with database values)
    const inc = toNumber(o.row.Inc);
    const fields = [
      ['Name', o.row.Name],
      ['JCAT', o.jcat],
      ['Type', `${describeType(o.row.Type)} (${String(o.row.Type ?? '—').trim()})`],
      ['Status', `${describeStatus(o.row.Status)} (${String(o.row.Status ?? '—').trim()})`],
      ['Owner', o.row.Owner],
      ['Launched', o.launchYear],
      ['Came down', o.decayYear ?? 'still up'],
      ['Perigee', km(o.perigee)],
      ['Apogee', km(o.apogee)],
      ['Inclination', inc === null ? '—' : `${inc.toFixed(1)}°`],
      ['One orbit', o.altitude > 0 ? `about ${formatPeriod(o)}` : '—'],
    ];
    infoList.replaceChildren();
    for (const [label, value] of fields) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value ?? '—';
      infoList.append(dt, dd);
    }
    infoList.hidden = false;
    infoEmpty.hidden = true;
    addButton.hidden = false;
    addButton.disabled = false;
    addButton.textContent = '+ Watchlist';

    // draw its whole orbit as a loop of 128 points
    const loop = [];
    for (let k = 0; k < 128; k++) loop.push(orbitPosition(o, (k / 128) * 2 * Math.PI, new THREE.Vector3()));
    orbitLine.geometry.dispose();
    orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(loop);
    orbitLine.material.color.set(TYPES[o.typeIndex].color);

    const show = visible[o.index] === 1;
    marker.visible = show;
    orbitLine.visible = show;
    currentPosition(o, marker.position);
  }

  // same idea as the "+ Watchlist" button on the Search tab (uses watchlistAdd)
  async function addSelectedToWatchlist() {
    if (!selected) return;
    const user = getUser();
    if (!user) {
      showMessage(message, 'Sign in on the Account tab first.', 'error');
      return;
    }
    const o = selected;
    const note = prompt(`Add "${o.name}" to your watchlist.\nNote (optional):`, '');
    if (note === null) return; // cancelled

    addButton.disabled = true;
    try {
      await api('/api/watchlist', 'POST', { userId: user.UserID, jcat: o.jcat, note });
      addButton.textContent = 'Added';
      showMessage(message, `Added "${o.name}" to your watchlist.`, 'ok');
    } catch (err) {
      addButton.disabled = false;
      showMessage(message, err.message, 'error');
    }
  }

  // ---------------- "Find an object" box ----------------
  // searches the objects already loaded in the browser (no extra query).
  // best match: exact name, then name starts with it, then name contains it,
  // preferring objects that are already visible.

  function findObject(text) {
    if (!objects.length) {
      showMessage(message, 'The objects are not loaded yet.', 'error');
      return;
    }
    const wanted = text.toLowerCase();
    let best = null;
    let bestScore = 0;
    for (const o of objects) {
      const name = o.name.toLowerCase();
      let score = 0;
      if (name === wanted || o.jcat.toLowerCase() === wanted) score = 3;
      else if (name.startsWith(wanted)) score = 2;
      else if (name.includes(wanted)) score = 1;
      if (score === 0) continue;
      if (visible[o.index]) score += 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = o;
      }
    }
    if (!best) {
      showMessage(message, `No object named "${text}" was found.`, 'error');
      return;
    }

    // if the filters hide it, change them so it shows up
    const changes = [];
    const lastYear = best.decayYear ?? THIS_YEAR;
    if (filters.year < best.launchYear || filters.year > lastYear) {
      stopPlaying();
      setYear(filters.year < best.launchYear ? best.launchYear : lastYear);
      changes.push(`year moved to ${filters.year}`);
    }
    if (best.altitude < filters.minAlt || best.altitude > filters.maxAlt) {
      setAltitudeRange(-Infinity, Infinity);
      changes.push('altitude reset');
    }
    if (!filters.typeOn[best.typeIndex]) {
      filters.typeOn[best.typeIndex] = true;
      TYPES[best.typeIndex].checkbox.checked = true;
      applyFilters();
      changes.push(`${TYPES[best.typeIndex].label} turned on`);
    }

    select(best);

    // turn the camera to look at it (same zoom as before)
    const distance = camera.position.length();
    currentPosition(best, camera.position);
    camera.position.setLength(Math.max(distance, best.radius + 1));

    let result = `Found "${best.name}".`;
    if (changes.length) result += ` (${changes.join(', ')} so you can see it)`;
    showMessage(message, result, 'ok');
  }

  // ---------------- wiring up the controls ----------------

  // type checkboxes with a color dot and a count
  for (const [i, t] of TYPES.entries()) {
    const label = document.createElement('label');
    label.className = 'type-toggle';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = true;
    box.addEventListener('change', () => {
      filters.typeOn[i] = box.checked;
      applyFilters();
    });
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = t.color;
    const text = document.createElement('span');
    text.textContent = t.label;
    const count = document.createElement('span');
    count.className = 'type-count';
    label.append(box, swatch, text, count);
    typeList.append(label);
    t.checkbox = box;
    t.countEl = count;
  }

  yearSlider.min = FIRST_YEAR;
  yearSlider.max = THIS_YEAR;
  yearSlider.value = THIS_YEAR;
  yearSlider.addEventListener('input', () => {
    stopPlaying();
    setYear(Number(yearSlider.value));
  });
  playButton.addEventListener('click', togglePlay);

  altMinSlider.max = SLIDER_STEPS;
  altMaxSlider.max = SLIDER_STEPS;
  altMinSlider.value = 0;
  altMaxSlider.value = SLIDER_STEPS;
  // the two sliders push each other so "from" never goes past "to"
  altMinSlider.addEventListener('input', () => {
    if (Number(altMinSlider.value) > Number(altMaxSlider.value)) altMaxSlider.value = altMinSlider.value;
    readAltitudeSliders();
  });
  altMaxSlider.addEventListener('input', () => {
    if (Number(altMaxSlider.value) < Number(altMinSlider.value)) altMinSlider.value = altMaxSlider.value;
    readAltitudeSliders();
  });
  for (const btn of document.querySelectorAll('[data-alt-preset]')) {
    btn.addEventListener('click', () => {
      const [min, max] = PRESETS[btn.dataset.altPreset];
      setAltitudeRange(min, max);
    });
  }

  findForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = findInput.value.trim();
    if (text) findObject(text);
  });
  addButton.addEventListener('click', addSelectedToWatchlist);

  // only build/animate the globe while its tab is open (saves CPU/battery on other tabs)
  document.addEventListener('tabshown', (e) => {
    if (e.detail === 'globe') {
      if (!started) startGlobe();
      else {
        startLoop();
        if (!objects.length) loadObjects(); // retry, e.g. after the query gets written
      }
    } else {
      stopLoop();
      stopPlaying();
    }
  });

  applyFilters(); // fill in the labels
})();
