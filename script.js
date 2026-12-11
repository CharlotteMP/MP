// ============================================================================
// FUEL CELL STACK VISUALIZER - 3D Interactive Model
// ============================================================================
// This script creates an interactive 3D visualization of a fuel cell stack
// using Three.js. It allows users to explode/assemble the stack and click
// on components to view detailed information.
// ============================================================================


// ============================================================================
// SECTION 1: CONFIGURATION & CONSTANTS
// ============================================================================

// SCALING: Converts model units (mm) to a reasonable display size
const SCALE_FACTOR = 0.005;

// ASSEMBLY: Controls spacing between layers in the assembled view
// Increase (e.g., 15→20) to reduce gaps; decrease to increase gaps
const COMPRESSION_RATIO = 15.0;

// EXPLOSION: Controls spread of layers in exploded view
// Decrease (e.g., 0.3→0.2) to make explosion tighter; increase for more spread
const EXPLOSION_SCALE = 0.3;

// ANIMATION: Duration in seconds for explosion/assembly transitions
const ANIMATION_DURATION = 1.2;

// BIPOLAR PLATE POSITIONING: Fine-tune adjustments for flow field channel plate
const BIPOLAR_X_SHIFT = 0.0;  // Positive = Right, Negative = Left
const BIPOLAR_Z_SHIFT = 0.4;  // Positive = Back, Negative = Forward

// Y-AXIS SHIFTS: Vertical fine-tuning for each component to fix alignment
const STACK_HOLDER_Y_SHIFT = 0.16;
const COLLECTOR_BOTTOM_Y_SHIFT = 0.12;
const BIPOLAR_BOTTOM_LAYER_Y_SHIFT = 0.055;
const GDL_BOTTOM_Y_SHIFT = 0.04;
const CCM_LAYER_Y_SHIFT = 0;
const GDL_TOP_Y_SHIFT = -0.04;
const BIPOLAR_TOP_LAYER_Y_SHIFT = -0.080;
const COLLECTOR_TOP_Y_SHIFT = -0.12;
const UPMOST_SUP_REVISIONED_Y_SHIFT = -0.185;


// ============================================================================
// SECTION 2: THREE.JS CORE SETUP
// ============================================================================

const container = document.getElementById('viewer-container');

// Scene and camera configuration
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
    50,
    container.clientWidth / container.clientHeight,
    0.01,
    100
);

// Renderer with tone mapping for realistic lighting
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
container.appendChild(renderer.domElement);

// Orbit controls for user interaction
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 0.5;
controls.maxDistance = 5;

// Lighting setup
const sceneBackground = new THREE.Color(0xeeeeee);
scene.background = sceneBackground;

const pmremGenerator = new THREE.PMREMGenerator(renderer);
const cubeRenderTarget = pmremGenerator.fromScene(scene);
scene.environment = cubeRenderTarget.texture;
pmremGenerator.dispose();

const directionalLight = new THREE.DirectionalLight(0xffffff, 3.0);
directionalLight.position.set(10, 10, 5);
scene.add(directionalLight);

camera.position.set(0.5, 2.5, 2.5);


// ============================================================================
// SECTION 3: COMPONENT DATA
// ============================================================================

// Layer order: 1 (Bottom) to 9 (Top)
// Each component references a 3D model file and its position in the stack
const COMPONENT_FILES = [
    { name: 'end_plate', path: 'stack_holder_prt.glb', offset: -5.0, manualYShift: STACK_HOLDER_Y_SHIFT },
    { name: 'current_collector', path: 'collector_layer_prt.glb', offset: -4.0, manualYShift: COLLECTOR_BOTTOM_Y_SHIFT },
    { name: 'flow_field_channel_plate', path: 'bipolar_layer_prt.glb', offset: -3.0, manualYShift: BIPOLAR_BOTTOM_LAYER_Y_SHIFT },
    { name: 'gas_diffusion_layer', path: 'layer_bot_gdl_prt.glb', offset: -2.0, manualYShift: GDL_BOTTOM_Y_SHIFT },
    { name: 'catalyst_coated_membrane', path: 'ccm_layer_prt.glb', offset: -1.0, manualYShift: CCM_LAYER_Y_SHIFT },
    { name: 'gas_diffusion_layer', path: 'layer_bot_gdl_prt.glb', offset: 0.0, manualYShift: GDL_TOP_Y_SHIFT },
    { name: 'flow_field_channel_plate', path: 'bipolar_layer_prt.glb', offset: 1.0, manualYShift: BIPOLAR_TOP_LAYER_Y_SHIFT },
    { name: 'current_collector', path: 'collector_top.glb', offset: 2.0, manualYShift: COLLECTOR_TOP_Y_SHIFT },
    { name: 'end_plate', path: 'upmost_sup_revisioned_prt.glb', offset: 3.0, manualYShift: UPMOST_SUP_REVISIONED_Y_SHIFT },
];


// ============================================================================
// SECTION 4: MATERIALS & COLORS
// ============================================================================

// Component-specific colors (in hexadecimal)
const COMPONENT_COLORS = {
    end_plate: 0x676767,                    // Dark gray
    current_collector: 0xf59e0b,            // Amber
    gas_diffusion_layer: 0x232323,          // Black
    catalyst_coated_membrane: 0x3b82f6,     // Blue
};

/**
 * Applies PBR material and color to a component and computes normals.
 * Stores original color for later restoration.
 * @param {THREE.Mesh | THREE.Group} mesh - The component mesh to shade
 * @param {string} componentName - Name of the component (used to look up color)
 */
function applyShadingAndColor(mesh, componentName) {
    const color = COMPONENT_COLORS[componentName] || 0xffffff;

    const material = new THREE.MeshStandardMaterial({
        color,
        metalness: 0.15,
        roughness: 0.45,
    });

    mesh.traverse(child => {
        if (child.isMesh) {
            child.material = material.clone();
            child.geometry.computeVertexNormals();
            child.userData.originalColor = material.color.clone();
        }
    });
}

/**
 * Highlights a component by changing its color to dark gray.
 * Used when a component is clicked/selected.
 * @param {THREE.Group} group - The component group to highlight
 */
function highlightComponent(group) {
    group.traverse(child => {
        if (child.isMesh) {
            child.material.color.set(0x676767); // Dark gray highlight
        }
    });
}

/**
 * Restores a component to its original color.
 * @param {THREE.Group} group - The component group to reset
 */
function resetComponentColor(group) {
    group.traverse(child => {
        if (child.isMesh && child.userData.originalColor) {
            child.material.color.copy(child.userData.originalColor);
        }
    });
}




// ============================================================================
// SECTION 5: VISUALIZATION & EFFECTS
// ============================================================================

/**
 * Creates an edge outline for a component using EdgesGeometry.
 * Draws lines where face angles are sharp (≥30°), giving a clean technical look.
 * @param {THREE.Mesh} mesh - The component mesh to outline
 */
function createEdgeOutline(mesh) {
    const outlineMaterial = new THREE.LineBasicMaterial({
        color: 0x000000,
        linewidth: 2,
    });

    mesh.traverse(child => {
        if (child.isMesh) {
            const edges = new THREE.EdgesGeometry(child.geometry, 30); // 30° threshold
            const line = new THREE.LineSegments(edges, outlineMaterial);

            line.scale.copy(child.scale);
            line.position.copy(child.position);
            line.rotation.copy(child.rotation);

            child.parent.add(line);
        }
    });
}

/**
 * Creates a sprite-based label for a component.
 * Labels appear above components in exploded view.
 * @param {string} text - The label text to display
 * @returns {THREE.Sprite} A sprite object ready to be added to the scene
 */
function createLabelSprite(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024; 
    canvas.height = 256; 

    const ctx = canvas.getContext('2d');
    ctx.font = "70px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "white";
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
    const sprite = new THREE.Sprite(material);

    // Scale labels to be visible relative to the small model
    sprite.scale.set(1.5, 0.4, 1);

    return sprite;
}

/**
 * Converts a file name to human-readable format.
 * Example: "bipolar_layer_prt" → "Bipolar Layer Prt"
 * @param {string} fileName - The file or component name to humanize
 * @returns {string} Formatted, human-readable name
 */
function humanizeFileName(fileName) {
  return fileName
    .replace(/\.[^/.]+$/, "")    // Remove file extension
    .replace(/_/g, " ")          // Replace underscores with spaces
    .replace(/\b\w/g, c => c.toUpperCase()); // Capitalize first letter of each word
}




// ============================================================================
// SECTION 6: MODEL LOADING
// ============================================================================

const loader = new THREE.GLTFLoader();
const componentMeshes = [];
const originalPositions = new Map();
const clock = new THREE.Clock();

/**
 * Recursively loads all components from COMPONENT_FILES.
 * Each component is positioned according to assembly layout and orientation.
 * @param {number} index - Current component index being loaded
 */
function loadComponent(index) {
    if (index >= COMPONENT_FILES.length) {
        onAllComponentsLoaded();
        return;
    }

    const component = COMPONENT_FILES[index];
    const manualYShift = component.manualYShift || 0.0;

    loader.load(
        component.path,
        function (gltf) {
            const mesh = gltf.scene;

            let componentMesh = null;
            mesh.traverse(child => {
                if (child.isMesh || child.isGroup) {
                    child.name = component.name;
                    componentMesh = child;
                }
            });

            if (componentMesh) {
                // Wrap mesh in a Group for cleaner animation
                const componentGroup = new THREE.Group();
                componentGroup.add(componentMesh);

                componentMesh.position.set(0, 0, 0);

                // Apply material and color
                applyShadingAndColor(componentMesh, component.name);

                // --- Rotation & Position Adjustments ---

                // Default orientation (flip 90° for most parts)
                if (component.name !== 'flow_field_channel_plate') {
                    componentMesh.rotation.x = -Math.PI / 2;
                }

                // Bipolar plate specific positioning
                if (component.name === 'flow_field_channel_plate') {
                    componentMesh.position.x = BIPOLAR_X_SHIFT;
                    componentMesh.position.z = BIPOLAR_Z_SHIFT;
                }

                // Flip the TOP bipolar plate (offset === 1)
                if (component.name === 'flow_field_channel_plate' && component.offset === 1.0) {
                    componentGroup.rotation.x = Math.PI;
                    componentMesh.position.z = 0.0;
                }

                // Flip the TOP end plate (offset === 3)
                if (component.name === 'end_plate' && component.offset === 3.0) {
                    componentGroup.rotation.x = Math.PI;
                    componentMesh.position.z = -0.4;
                }

                // Apply scaling
                componentMesh.scale.set(SCALE_FACTOR, SCALE_FACTOR, SCALE_FACTOR);

                // Add edge outlines for visual clarity
                createEdgeOutline(componentMesh);

                // Calculate assembled position
                const scaledOffset = component.offset;
                const initialAssembledY = scaledOffset / COMPRESSION_RATIO;

                componentGroup.position.y = initialAssembledY + manualYShift;

                // Store explosion data
                componentGroup.userData.explosionOffset = scaledOffset;
                componentGroup.userData.manualYShift = manualYShift;

                // Create and attach label
                const cleanName = humanizeFileName(component.name);
                const label = createLabelSprite(cleanName);

                label.position.set(-0.5, 0.05, 0); 
                label.visible = false; // Hidden in assembled view

                componentGroup.add(label);
                componentGroup.userData.label = label;

                if (component.name === 'catalyst_coated_membrane') {
                    
                    const sprayButton = document.createElement('button');

                    sprayButton.innerHTML = 'Spraying Methods';

                    sprayButton.style.position = 'fixed';
                    sprayButton.style.left = '280px';
                    sprayButton.style.top = '430px';
                    sprayButton.style.background = '#dc2626';
                    sprayButton.style.color = 'white';
                    sprayButton.style.border = 'none';
                    sprayButton.style.borderRadius = '6px';
                    sprayButton.style.padding = '8px 12px';
                    sprayButton.style.cursor = 'pointer';
                    sprayButton.style.zIndex = '9999';
                    sprayButton.style.pointerEvents = 'auto';

                    document.body.appendChild(sprayButton);

                    
                    sprayButton.onclick = function() {

                        sprayButton.style.display = 'none';

                        let description = `
                            <h2>CCM Spraying Methods</h2>

                            <button id="ultrasonic-btn" style="display:block;width:100%;margin:10px 0;padding:10px;background:#dc2626;color:white;border:none;border-radius:6px;cursor:pointer;">
                                Ultrasonic Spray Coating
                            </button>

                            <button id="slotdie-btn" style="display:block;width:100%;margin:10px 0;padding:10px;background:#dc2626;color:white;border:none;border-radius:6px;cursor:pointer;">
                                Slot-Die Coating
                            </button>

                            <button id="inkjet-btn" style="display:block;width:100%;margin:10px 0;padding:10px;background:#dc2626;color:white;border:none;border-radius:6px;cursor:pointer;">
                                Inkjet Coating
                            </button>

                            <button id="knife-btn" style="display:block;width:100%;margin:10px 0;padding:10px;background:#dc2626;color:white;border:none;border-radius:6px;cursor:pointer;">
                                Knife Coating
                            </button>
                        `;

                        openPopup("CCM Spraying Methods", description, "");

                        document.getElementById('ultrasonic-btn').onclick = function() {

                            const animationHTML = `
                            <style>
                                .ultra-scene {
                                    position: relative;
                                    width: 100%;
                                    height: 300px;
                                    background: linear-gradient(#dce8f1, #8799a8);
                                    border-radius: 10px;
                                    overflow: hidden;
                                }

                                .ultra-frame {
                                    position: absolute;
                                    top: 25px;
                                    left: 8%;
                                    width: 84%;
                                    height: 12px;
                                    background: linear-gradient(#687785, #263746, #8293a1);
                                    border-radius: 4px;
                                }

                                .ultra-head {
                                    position: absolute;
                                    top: 35px;
                                    left: 20%;
                                    width: 65px;
                                    height: 65px;
                                    background: linear-gradient(90deg, #657786, #e2e8ed, #657786);
                                    border: 2px solid #536575;
                                    border-radius: 6px;
                                    animation: headMove 5s ease-in-out infinite alternate;
                                    z-index: 4;
                                }

                                .ultra-head::after {
                                    content: "";
                                    position: absolute;
                                    width: 18px;
                                    height: 35px;
                                    left: 21px;
                                    top: 63px;
                                    background: linear-gradient(90deg, #687b8b, #e7edf1, #687b8b);
                                    border: 1px solid #526474;
                                }

                                .ultra-nozzle {
                                    position: absolute;
                                    top: 130px;
                                    left: 22px;
                                    width: 14px;
                                    height: 12px;
                                    background: #34495a;
                                    border-radius: 0 0 5px 5px;
                                }

                                .ultra-spray {
                                    position: absolute;
                                    top: 105px;
                                    left: 50%;
                                    width: 150px;
                                    height: 100px;
                                    transform: translateX(-50%);
                                    background: linear-gradient(
                                        to bottom,
                                        rgba(220,245,255,0.65),
                                        rgba(220,245,255,0.25),
                                        transparent
                                    );
                                    clip-path: polygon(46% 0, 54% 0, 100% 100%, 0 100%);
                                    animation: sprayPulse 1.2s ease-in-out infinite;
                                    z-index: 3;
                                }

                                .ultra-droplets {
                                    position: absolute;
                                    top: 108px;
                                    left: 50%;
                                    width: 120px;
                                    height: 100px;
                                    transform: translateX(-50%);
                                    z-index: 5;
                                }

                                .ultra-droplets span {
                                    position: absolute;
                                    top: 0;
                                    width: 5px;
                                    height: 5px;
                                    background: #e8faff;
                                    border-radius: 50%;
                                    box-shadow: 0 0 5px white;
                                    animation: dropletsFall 1s linear infinite;
                                }

                                .ultra-droplets span:nth-child(1) { left:45%; animation-delay:0s; }
                                .ultra-droplets span:nth-child(2) { left:35%; animation-delay:.2s; }
                                .ultra-droplets span:nth-child(3) { left:55%; animation-delay:.4s; }
                                .ultra-droplets span:nth-child(4) { left:25%; animation-delay:.1s; }
                                .ultra-droplets span:nth-child(5) { left:65%; animation-delay:.3s; }
                                .ultra-droplets span:nth-child(6) { left:40%; animation-delay:.5s; }
                                .ultra-droplets span:nth-child(7) { left:60%; animation-delay:.6s; }
                                .ultra-droplets span:nth-child(8) { left:50%; animation-delay:.7s; }
                                .ultra-droplets span:nth-child(9) { left:30%; animation-delay:.8s; }
                                .ultra-droplets span:nth-child(10) { left:70%; animation-delay:.9s; }

                                .ultra-platform {
                                    position: absolute;
                                    bottom: 30px;
                                    left: 8%;
                                    width: 84%;
                                    height: 24px;
                                    background: linear-gradient(#657786, #263746);
                                    transform: skewX(-8deg);
                                }

                                .ultra-membrane {
                                    position: absolute;
                                    bottom: 54px;
                                    left: 13%;
                                    width: 74%;
                                    height: 16px;
                                    background: linear-gradient(#f5f6f7, #b9c5ce);
                                    transform: skewX(-8deg);
                                    border: 1px solid #718391;
                                    overflow: hidden;
                                }

                                .ultra-coating {
                                    position: absolute;
                                    inset: 0;
                                    background: linear-gradient(#343b43, #151b22);
                                    opacity: .15;
                                    animation: coatingBuild 5s linear infinite;
                                }

                                @keyframes headMove {
                                    from { left: 20%; }
                                    to { left: 65%; }
                                }

                                @keyframes sprayPulse {
                                    0%, 100% { opacity: .45; }
                                    50% { opacity: 1; }
                                }

                                @keyframes dropletsFall {
                                    0% { transform:translateY(0); opacity:0; }
                                    20% { opacity:1; }
                                    100% { transform:translateY(95px); opacity:0; }
                                }

                                @keyframes coatingBuild {
                                    0% { opacity:.1; }
                                    80%, 100% { opacity:.9; }
                                }
                            </style>

                            <h3>Ultrasonic Spray Coating</h3>

                            <p>
                                The ultrasonic nozzle produces fine catalyst ink droplets.
                                These droplets are sprayed onto the membrane surface to form
                                a catalyst layer.
                            </p>

                            <div class="ultra-scene">
                                <div class="ultra-frame"></div>

                                <div class="ultra-head">
                                    <div class="ultra-nozzle"></div>

                                    <div class="ultra-spray"></div>

                                    <div class="ultra-droplets">
                                        ${Array.from({length: 10}, () => '<span></span>').join('')}
                                    </div>
                                </div>

                                <div class="ultra-platform"></div>

                                <div class="ultra-membrane">
                                    <div class="ultra-coating"></div>
                                </div>
                            </div>

                            <p style="text-align:center;color:#64748b;font-size:13px;">
                                Animated illustration of ultrasonic spray coating
                            </p>

                            <div class="coating-info">
                                <div class="advantages">
                                    <h3>Advantages</h3>
                                    <ul>
                                        <li><strong>Uniform coating:</strong> Produces a relatively even catalyst layer across the membrane.</li>
                                        <li><strong>Precise control:</strong> Coating thickness can be adjusted by controlling spray parameters such as nozzle speed and ink flow rate.</li>
                                        <li><strong>Reduced material waste:</strong> Fine droplets help reduce excess catalyst ink usage.</li>
                                        <li><strong>Suitable for thin coatings:</strong> Can produce thin catalyst layers through multiple spray passes.</li>
                                        <li><strong>Flexible application:</strong> Can coat different substrate sizes and shapes.</li>
                                    </ul>
                                </div>

                                <div class="disadvantages">
                                    <h3>Disadvantages</h3>
                                    <ul>
                                        <li><strong>Slow coating process:</strong> Multiple spray passes may be needed to achieve the desired thickness.</li>
                                        <li><strong>Parameter-sensitive:</strong> Incorrect spray settings can cause uneven coating.</li>
                                        <li><strong>Solvent compatibility:</strong> Some ink solvents may cause the membrane to swell or deform.</li>
                                        <li><strong>Equipment cost:</strong> Ultrasonic spray equipment can be relatively expensive.</li>
                                        <li><strong>Overspray:</strong> Some catalyst ink droplets may miss the membrane, resulting in material loss.</li>
                                    </ul>
                                </div>
                            </div>

                            <div class="coating-references">
                                <h3>References</h3>
                                <ol>
                                    <li>
                                        Turtayeva, Z., Xu, F., Dillet, J., Mozet, K., Peignier, R.,
                                        Celzard, A., & Maranzana, G. (2022).
                                        Manufacturing catalyst-coated membranes by ultrasonic spray
                                        deposition for PEMFC: Identification of key parameters and
                                        their impact on PEMFC performance.
                                        <em>International Journal of Hydrogen Energy, 47</em>(36),
                                        16165–16178.
                                        <a href="https://doi.org/10.1016/j.ijhydene.2022.03.043"
                                        target="_blank">https://doi.org/10.1016/j.ijhydene.2022.03.043</a>
                                    </li>
                                    <li>
                                        Ultra-low Pt loading for proton exchange membrane fuel cells
                                        by catalyst coating technique with ultrasonic spray coating
                                        machine. (2012).
                                        <em>International Journal of Hydrogen Energy, 37</em>(18),
                                        13872–13879.
                                        <a href="https://doi.org/10.1016/j.ijhydene.2012.04.108"
                                        target="_blank">https://doi.org/10.1016/j.ijhydene.2012.04.108</a>
                                    </li>
                                </ol>
                            </div>
                            `;

                            openPopup(
                                "Ultrasonic Spray Coating",
                                "",
                                animationHTML
                            );
                        };
                        
                        document.getElementById('slotdie-btn').onclick = function() {

                            const animationHTML = `
                            <style>
                                .slot-scene {
                                    position: relative;
                                    width: 100%;
                                    height: 340px;
                                    background: linear-gradient(#e5edf3, #b7c7d2);
                                    border-radius: 10px;
                                    overflow: hidden;
                                }

                                /* Machine support */
                                .slot-frame {
                                    position: absolute;
                                    top: 25px;
                                    left: 15%;
                                    width: 70%;
                                    height: 10px;
                                    background: linear-gradient(#8293a1, #34495a, #8293a1);
                                    border-radius: 4px;
                                }

                                /* Ink supply pipe */
                                .slot-inlet {
                                    position: absolute;
                                    top: 35px;
                                    left: calc(50% - 12px);
                                    width: 24px;
                                    height: 65px;
                                    background: linear-gradient(90deg, #526879, #dce3e9, #526879);
                                    border: 2px solid #526575;
                                    border-radius: 4px;
                                }

                                .slot-ink {
                                    position: absolute;
                                    top: 0;
                                    left: 7px;
                                    width: 7px;
                                    height: 100%;
                                    background: #263746;
                                    animation: inkFlow 1s infinite;
                                }

                                /* Stationary coating head */
                                .slot-head {
                                    position: absolute;
                                    top: 95px;
                                    left: calc(50% - 75px);
                                    width: 150px;
                                    height: 65px;
                                    background: linear-gradient(
                                        90deg,
                                        #657786,
                                        #dce3e9,
                                        #8999a7,
                                        #657786
                                    );
                                    border: 2px solid #536575;
                                    border-radius: 6px 6px 2px 2px;
                                    box-shadow: 0 4px 8px rgba(0,0,0,.2);
                                    z-index: 4;
                                }

                                /* Narrow slot */
                                .slot-opening {
                                    position: absolute;
                                    bottom: -4px;
                                    left: 10px;
                                    width: 126px;
                                    height: 5px;
                                    background: #172b3b;
                                }

                                /* Catalyst ink between nozzle and membrane */
                                .slot-film {
                                    position: absolute;
                                    top: 158px;
                                    left: calc(50% - 62px);
                                    width: 124px;
                                    height: 28px;
                                    background: linear-gradient(
                                        90deg,
                                        rgba(45,55,65,.5),
                                        rgba(20,30,40,.95),
                                        rgba(45,55,65,.5)
                                    );
                                    clip-path: polygon(0 0, 100% 0, 90% 100%, 10% 100%);
                                    animation: filmFlow 1.5s infinite;
                                    z-index: 3;
                                }

                                /* Moving membrane */
                                .slot-belt {
                                    position: absolute;
                                    top: 185px;
                                    left: 0;
                                    width: 100%;
                                    height: 18px;
                                    background: #f1f5f7;
                                    border-top: 2px solid #8293a1;
                                    border-bottom: 2px solid #8293a1;
                                    overflow: hidden;
                                    z-index: 2;
                                }

                                /* Visible moving marks on the membrane */
                                .slot-belt::before {
                                    content: "";
                                    position: absolute;
                                    top: 0;
                                    left: 0;
                                    width: 200%;
                                    height: 100%;
                                    background: repeating-linear-gradient(
                                        90deg,
                                        transparent 0px,
                                        transparent 35px,
                                        rgba(70,90,110,0.45) 35px,
                                        rgba(70,90,110,0.45) 40px,
                                        transparent 40px,
                                        transparent 75px
                                    );
                                    animation: membraneMove 1.2s linear infinite;
                                }

                                /* Catalyst coating deposited by the nozzle */
                                .slot-coated {
                                    position: absolute;
                                    top: 0;
                                    left: 50%;
                                    width: 0;
                                    height: 100%;
                                    background: #252d36;
                                    z-index: 1;
                                    animation: coatingDeposit 4s linear infinite;
                                }

                                .slot-roller {
                                    position: absolute;
                                    top: 203px;
                                    width: 42px;
                                    height: 42px;
                                    border-radius: 50%;
                                    background: linear-gradient(
                                        90deg,
                                        #34495a,
                                        #dce3e9,
                                        #657786
                                    );
                                    border: 2px solid #526474;
                                    animation: rollerMove 1.2s linear infinite;
                                }

                                .slot-roller.left {
                                    left: 8%;
                                }

                                .slot-roller.right {
                                    right: 8%;
                                }

                                .slot-platform {
                                    position: absolute;
                                    top: 245px;
                                    left: 8%;
                                    width: 84%;
                                    height: 12px;
                                    background: linear-gradient(#657786, #263746);
                                    border-radius: 4px;
                                }

                                .slot-direction {
                                    position: absolute;
                                    bottom: 25px;
                                    width: 100%;
                                    text-align: center;
                                    color: #173e63;
                                    font-size: 13px;
                                    font-weight: bold;
                                }

                                /* Animation */
                                @keyframes membraneMove {
                                    from {
                                        transform: translateX(-75px);
                                    }
                                    to {
                                        transform: translateX(0);
                                    }
                                }

                                @keyframes rollerMove {
                                    from {
                                        transform: rotate(0deg);
                                    }
                                    to {
                                        transform: rotate(360deg);
                                    }
                                }

                                @keyframes inkFlow {
                                    0%, 100% { opacity: 0.5; }
                                    50% { opacity: 1; }
                                }

                                @keyframes filmFlow {
                                    0%, 100% { opacity: 0.65; }
                                    50% { opacity: 1; }
                                }
                                
                                @keyframes coatingDeposit {
                                    0% {
                                        width: 0;
                                    }
                                    100% {
                                        width: 50%;
                                    }
                                }

                            </style>

                            <h3>Slot-Die Coating</h3>

                            <p>
                                Catalyst ink is continuously supplied through a narrow slot
                                in the stationary coating head. As the membrane moves from
                                left to right underneath the head, catalyst ink is deposited
                                onto its surface to form a continuous catalyst layer.
                            </p>

                            <div class="slot-scene">

                                <div class="slot-frame"></div>

                                <div class="slot-inlet">
                                    <div class="slot-ink"></div>
                                </div>

                                <div class="slot-head">
                                    <div class="slot-opening"></div>
                                </div>

                                <div class="slot-film"></div>

                                <div class="slot-belt">
                                    <div class="slot-coated"></div>
                                </div>

                                <div class="slot-roller left"></div>
                                <div class="slot-roller right"></div>

                                <div class="slot-platform"></div>

                                <div class="slot-direction">
                                    MEMBRANE MOVEMENT →
                                </div>

                            </div>

                            <p style="text-align:center;color:#64748b;font-size:13px;">
                                Animated illustration of slot-die coating
                            </p>

                            <div class="coating-info">
                                <div class="advantages">
                                    <h3>Advantages</h3>
                                    <ul>
                                        <li><strong>Continuous coating:</strong> Suitable for producing catalyst layers continuously on moving membranes.</li>
                                        <li><strong>Consistent thickness:</strong> Can produce relatively uniform catalyst layers with proper control of coating parameters.</li>
                                        <li><strong>High production speed:</strong> Suitable for large-scale manufacturing.</li>
                                        <li><strong>Good material efficiency:</strong> Controlled ink delivery helps reduce material waste.</li>
                                        <li><strong>Scalable process:</strong> Can be integrated into roll-to-roll manufacturing.</li>
                                    </ul>
                                </div>

                                <div class="disadvantages">
                                    <h3>Disadvantages</h3>
                                    <ul>
                                        <li><strong>Ink viscosity requirements:</strong> Catalyst ink must have suitable flow properties for stable coating.</li>
                                        <li><strong>Parameter-sensitive:</strong> Incorrect coating speed or flow rate can cause uneven thickness.</li>
                                        <li><strong>Edge defects:</strong> Coating may produce uneven edges or thickness variations.</li>
                                        <li><strong>Setup requirements:</strong> Requires careful adjustment of the coating gap and ink flow.</li>
                                        <li><strong>Limited flexibility:</strong> Less suitable for irregularly shaped substrates.</li>
                                    </ul>
                                </div>
                            </div>

                            <div class="coating-references">
                                <h3>References</h3>
                                <ol>
                                    <li>
                                        Sharma, J. K., Lyu, X., Reshetenko, T., Polizos, G., Livingston, K. M.,
                                        Li, J., Wood, D. L., & Serov, A. (2022).
                                        Catalyst layer formulations for slot-die coating of PEM fuel cell electrodes.
                                        <em>International Journal of Hydrogen Energy, 47</em>(84), 35838–35850.
                                        <a href="https://doi.org/10.1016/j.ijhydene.2022.08.157" target="_blank">
                                            https://doi.org/10.1016/j.ijhydene.2022.08.157
                                        </a>
                                    </li>
                                    <li>
                                        Creel, E. B., Tjiptowidjojo, K., Lee, J. A., Livingston, K. M.,
                                        Schunk, P. R., Bell, N. S., Serov, A., & Wood, D. L. (2022).
                                        Slot-die-coating operability windows for polymer electrolyte membrane fuel cell cathode catalyst layers.
                                        <em>Journal of Colloid and Interface Science, 610</em>, 474–485.
                                        <a href="https://doi.org/10.1016/j.jcis.2021.11.047" target="_blank">
                                            https://doi.org/10.1016/j.jcis.2021.11.047
                                        </a>
                                    </li>
                                </ol>
                            </div>
                            `;

                            openPopup("Slot-Die Coating", "", animationHTML);
                        };


                        document.getElementById('inkjet-btn').onclick = function() {

                            const animationHTML = `
                            <style>
                                .inkjet-scene {
                                    position: relative;
                                    width: 100%;
                                    height: 340px;
                                    background: linear-gradient(#e5edf3, #b7c7d2);
                                    border-radius: 10px;
                                    overflow: hidden;
                                }

                                /* Printer support */
                                .inkjet-frame {
                                    position: absolute;
                                    top: 35px;
                                    left: 8%;
                                    width: 84%;
                                    height: 9px;
                                    background: linear-gradient(#8293a1, #34495a, #8293a1);
                                    border-radius: 4px;
                                }

                                /* Moving printhead */
                                .inkjet-head {
                                    position: absolute;
                                    top: 48px;
                                    left: 10%;
                                    width: 75px;
                                    height: 65px;
                                    background: linear-gradient(
                                        90deg,
                                        #526879,
                                        #dce3e9,
                                        #657786
                                    );
                                    border: 2px solid #526575;
                                    border-radius: 6px;
                                    z-index: 5;
                                    animation: printheadMove 12s linear infinite;
                                }

                                /* Ink reservoir */
                                .inkjet-reservoir {
                                    position: absolute;
                                    top: -28px;
                                    left: 24px;
                                    width: 25px;
                                    height: 28px;
                                    background: linear-gradient(90deg, #263746, #718392);
                                    border: 1px solid #34495a;
                                    border-radius: 4px 4px 0 0;
                                }

                                /* Nozzle */
                                .inkjet-nozzle {
                                    position: absolute;
                                    bottom: -10px;
                                    left: 50%;
                                    transform: translateX(-50%);
                                    width: 9px;
                                    height: 12px;
                                    background: #263746;
                                    border-radius: 0 0 3px 3px;
                                }

                                .inkjet-droplet {
                                    position: absolute;
                                    top: 115px;
                                    left: 50%;
                                    margin-left: -3.5px;
                                    width: 7px;
                                    height: 10px;
                                    background: #253746;
                                    border-radius: 50% 50% 55% 55%;
                                    opacity: 0;
                                    animation: dropletFall 0.8s infinite;
                                }

                                /* Ink droplets */
                                .inkjet-droplet:nth-child(2) {
                                    animation-delay: .25s;
                                }

                                .inkjet-droplet:nth-child(3) {
                                    animation-delay: .5s;
                                }


                                /* Membrane */
                                .inkjet-membrane {
                                    position: absolute;
                                    top: 220px;
                                    left: 8%;
                                    width: 84%;
                                    height: 22px;
                                    background: #f7f9fa;
                                    border: 2px solid #8293a1;
                                    border-radius: 2px;
                                    overflow: hidden;
                                }

                                /* Catalyst coating */
                                .inkjet-coating {
                                    position: absolute;
                                    top: 0;
                                    left: 0;
                                    width: 100%;
                                    height: 100%;
                                    background: repeating-linear-gradient(
                                        90deg,
                                        #252d36 0px,
                                        #252d36 5px,
                                        #39434d 5px,
                                        #39434d 9px
                                    );
                                    transform: scaleX(0);
                                    transform-origin: left;
                                    animation: coatingBuild 12s linear infinite;
                                }

                                /* Support platform */
                                .inkjet-platform {
                                    position: absolute;
                                    top: 248px;
                                    left: 8%;
                                    width: 84%;
                                    height: 12px;
                                    background: linear-gradient(#657786, #263746);
                                    border-radius: 4px;
                                }

                                .inkjet-label {
                                    position: absolute;
                                    bottom: 25px;
                                    width: 100%;
                                    text-align: center;
                                    color: #173e63;
                                    font-size: 13px;
                                    font-weight: bold;
                                }


                                @keyframes printheadMove {
                                    0%, 10% {
                                        left: 10%;
                                    }
                                    90% {
                                        left: 80%;
                                    }
                                    100% {
                                        left: 10%;
                                    }
                                }

                                @keyframes dropletFall {
                                    0%, 10% {
                                        opacity: 0;
                                        transform: translateY(0);
                                    }
                                    15%, 75% {
                                        opacity: 1;
                                        transform: translateY(0);
                                    }
                                    85%, 100% {
                                        opacity: 0;
                                        transform: translateY(95px);
                                    }
                                }

                                @keyframes coatingBuild {
                                    0%, 10% {
                                        transform: scaleX(0);
                                    }
                                    90% {
                                        transform: scaleX(1);
                                    }
                                    100% {
                                        transform: scaleX(0);
                                    }
                                }


                            </style>

                            <h3>Inkjet Coating</h3>

                            <p>
                                Inkjet coating uses a printhead to eject tiny droplets
                                of catalyst ink onto the membrane. The printhead moves
                                across the surface and deposits the droplets in controlled
                                positions to form a catalyst layer.
                            </p>

                            <div class="inkjet-scene">

                                <div class="inkjet-frame"></div>

                                <div class="inkjet-head">
                                    <div class="inkjet-reservoir"></div>
                                    <div class="inkjet-nozzle"></div>
                                    <div class="inkjet-droplet"></div>
                                    <div class="inkjet-droplet"></div>
                                    <div class="inkjet-droplet"></div>
                                </div>

                                <div class="inkjet-membrane">
                                    <div class="inkjet-coating"></div>
                                </div>

                                <div class="inkjet-platform"></div>

                                <div class="inkjet-label">
                                    CATALYST INK DROPLETS DEPOSITED ON MEMBRANE
                                </div>

                            </div>

                            <p style="text-align:center;color:#64748b;font-size:13px;">
                                Animated illustration of inkjet coating
                            </p>

                            <div class="coating-info">
                                <div class="advantages">
                                    <h3>Advantages</h3>
                                    <ul>
                                        <li><strong>Precise deposition:</strong> Deposits catalyst ink accurately in selected areas.</li>
                                        <li><strong>Low material waste:</strong> Uses small droplets of ink, reducing excess material.</li>
                                        <li><strong>Controlled coating:</strong> Allows adjustment of droplet size and deposition patterns.</li>
                                        <li><strong>Digital control:</strong> Coating patterns can be modified through software.</li>
                                        <li><strong>Suitable for small areas:</strong> Useful for precise and patterned catalyst deposition.</li>
                                    </ul>
                                </div>

                                <div class="disadvantages">
                                    <h3>Disadvantages</h3>
                                    <ul>
                                        <li><strong>Nozzle clogging:</strong> Catalyst particles may block the small printer nozzles.</li>
                                        <li><strong>Ink requirements:</strong> Requires suitable ink viscosity and particle size.</li>
                                        <li><strong>Limited production speed:</strong> May be slower when coating large membrane areas.</li>
                                        <li><strong>Droplet defects:</strong> Droplets may spread unevenly or form irregular patterns.</li>
                                        <li><strong>Equipment cost:</strong> Specialised printing equipment can be expensive.</li>
                                    </ul>
                                </div>
                            </div>

                            <div class="coating-references">
                                <h3>References</h3>
                                <ol>
                                    <li>
                                        Willert, A., Tabary, F. Z., Zubkova, T., Santangelo, P. E.,
                                        Romagnoli, M., & Baumann, R. R. (2022).
                                        Multilayer additive manufacturing of catalyst-coated membranes
                                        for polymer electrolyte membrane fuel cells by inkjet printing.
                                        <em>International Journal of Hydrogen Energy, 47</em>(48),
                                        20973–20986.
                                        <a href="https://doi.org/10.1016/j.ijhydene.2022.04.197"
                                        target="_blank">
                                            https://doi.org/10.1016/j.ijhydene.2022.04.197
                                        </a>
                                    </li>
                                    <li>
                                        Tamaki, Y., & Sugiura, K. (2021).
                                        Influence of the catalyst layer structure formed by inkjet
                                        coating printer on PEFC performance.
                                        <em>Polymers, 13</em>(6), 899.
                                        <a href="https://doi.org/10.3390/polym13060899"
                                        target="_blank">
                                            https://doi.org/10.3390/polym13060899
                                        </a>
                                    </li>
                                </ol>
                            </div>
                            `;

                            openPopup("Inkjet Coating", "", animationHTML);
                        };


                        document.getElementById('knife-btn').onclick = function() {

                            const animationHTML = `
                            <style>
                                .knife-scene {
                                    position: relative;
                                    width: 100%;
                                    height: 340px;
                                    background: linear-gradient(#e5edf3, #b7c7d2);
                                    border-radius: 10px;
                                    overflow: hidden;
                                }

                                /* Machine support */
                                .knife-frame {
                                    position: absolute;
                                    top: 40px;
                                    left: 12%;
                                    width: 76%;
                                    height: 10px;
                                    background: linear-gradient(#8293a1, #34495a, #8293a1);
                                    border-radius: 4px;
                                }
                                
                                /* Metal blade holder */
                                .knife-holder {
                                    position: absolute;
                                    top: 50px;
                                    left: calc(50% - 55px);
                                    width: 110px;
                                    height: 90px;
                                    background: linear-gradient(
                                        90deg,
                                        #526879,
                                        #dce3e9,
                                        #657786
                                    );
                                    border: 2px solid #526575;
                                    border-radius: 5px;
                                    z-index: 5;
                                }

                                /* Angled doctor blade */
                                .knife-blade {
                                    position: absolute;
                                    top: 125px;
                                    left: calc(50% - 8px);
                                    width: 16px;
                                    height: 82px;
                                    background: linear-gradient(
                                        90deg,
                                        #263746,
                                        #dce3e9,
                                        #526575
                                    );
                                    clip-path: polygon(
                                        0 0,
                                        100% 0,
                                        100% 100%,
                                        0 85%
                                    );
                                    transform: rotate(12deg);
                                    transform-origin: top center;
                                    z-index: 6;
                                }

                                /* Ink before the blade */                                                              
                                .knife-ink {
                                    position: absolute;
                                    top: 170px;
                                    left: calc(50% - 368px);
                                    width: 360px;
                                    height: 35px;
                                    background: linear-gradient(
                                        180deg,
                                        rgba(35,45,55,.75),
                                        #263746
                                    );
                                    border-radius: 50% 50% 0 0;
                                    z-index: 4;
                                    box-shadow: 0 3px 6px rgba(0,0,0,.25);
                                }

                                /* Moving membrane */
                                .knife-membrane {
                                    position: absolute;
                                    top: 205px;
                                    left: 0;
                                    width: 100%;
                                    height: 20px;
                                    background: #f7f9fa;
                                    border-top: 2px solid #8293a1;
                                    border-bottom: 2px solid #8293a1;
                                    overflow: hidden;
                                    z-index: 2;
                                }

                                /* Moving membrane marks */
                                .knife-membrane::before {
                                    content: "";
                                    position: absolute;
                                    width: 200%;
                                    height: 100%;
                                    background: repeating-linear-gradient(
                                        90deg,
                                        transparent 0px,
                                        transparent 35px,
                                        rgba(70,90,110,.4) 35px,
                                        rgba(70,90,110,.4) 40px,
                                        transparent 40px,
                                        transparent 75px
                                    );
                                    animation: membraneTravel 2s linear infinite;
                                }

                                /* Catalyst coating behind the blade */
                                .knife-coated {
                                    position: absolute;
                                    top: 0;
                                    left: calc(50% - 8px);
                                    width: calc(50% + 8px);
                                    height: 100%;
                                    background: #252d36;
                                    z-index: 1;
                                }

                                /* Support rollers */
                                .knife-roller {
                                    position: absolute;
                                    top: 228px;
                                    width: 42px;
                                    height: 42px;
                                    border-radius: 50%;
                                    background: linear-gradient(
                                        90deg,
                                        #34495a,
                                        #dce3e9,
                                        #657786
                                    );
                                    border: 2px solid #526474;
                                    animation: rollerSpin 2s linear infinite;
                                }

                                .knife-roller.left {
                                    left: 8%;
                                }

                                .knife-roller.right {
                                    right: 8%;
                                }

                                /* Platform */
                                .knife-platform {
                                    position: absolute;
                                    top: 270px;
                                    left: 8%;
                                    width: 84%;
                                    height: 12px;
                                    background: linear-gradient(#657786, #263746);
                                    border-radius: 4px;
                                }

                                .knife-label {
                                    position: absolute;
                                    bottom: 25px;
                                    width: 100%;
                                    text-align: center;
                                    color: #173e63;
                                    font-size: 13px;
                                    font-weight: bold;
                                }

                                @keyframes membraneTravel {
                                    from {
                                        transform: translateX(-75px);
                                    }
                                    to {
                                        transform: translateX(0);
                                    }
                                }

                                @keyframes rollerSpin {
                                    from {
                                        transform: rotate(0deg);
                                    }
                                    to {
                                        transform: rotate(360deg);
                                    }
                                }

                                @keyframes inkSpread {
                                    0%, 10% {
                                        opacity: .5;
                                    }
                                    50%, 90% {
                                        opacity: 1;
                                    }
                                    100% {
                                        opacity: .5;
                                    }
                                }
                            </style>

                            <h3>Knife Coating</h3>

                            <p>
                                Knife coating uses a fixed blade to spread catalyst ink
                                over a moving membrane. The gap between the blade and
                                the membrane controls the thickness of the wet catalyst
                                layer deposited on the surface.
                            </p>

                            <div class="knife-scene">

                                <div class="knife-frame"></div>

                                <div class="knife-holder"></div>

                                <div class="knife-blade"></div>

                                <div class="knife-ink"></div>

                                <div class="knife-membrane">
                                    <div class="knife-coated"></div>
                                </div>

                                <div class="knife-roller left"></div>
                                <div class="knife-roller right"></div>

                                <div class="knife-platform"></div>

                                <div class="knife-label">
                                    MEMBRANE MOVEMENT →
                                </div>

                            </div>

                            <p style="text-align:center;color:#64748b;font-size:13px;">
                                Animated illustration of knife coating
                            </p>

                            <div class="coating-info">
                                <div class="advantages">
                                    <h3>Advantages</h3>
                                    <ul>
                                        <li><strong>Simple process:</strong> Uses a doctor blade to spread catalyst ink across the membrane.</li>
                                        <li><strong>Uniform thickness:</strong> Can produce a consistent catalyst layer with proper blade-gap adjustment.</li>
                                        <li><strong>Adjustable coating thickness:</strong> Thickness can be controlled by changing the blade gap.</li>
                                        <li><strong>Low material waste:</strong> Excess ink can be reduced through controlled application.</li>
                                        <li><strong>Suitable for larger areas:</strong> Can coat relatively wide membrane surfaces.</li>
                                    </ul>
                                </div>

                                <div class="disadvantages">
                                    <h3>Disadvantages</h3>
                                    <ul>
                                        <li><strong>Surface defects:</strong> May produce streaks or uneven coating if the blade is not properly adjusted.</li>
                                        <li><strong>Ink viscosity requirements:</strong> Catalyst ink must have suitable viscosity for smooth spreading.</li>
                                        <li><strong>Membrane damage:</strong> Excessive blade pressure may damage or deform the membrane.</li>
                                        <li><strong>Limited complex shapes:</strong> Less suitable for irregularly shaped substrates.</li>
                                        <li><strong>Manual adjustment:</strong> Requires careful control of blade position, gap and coating speed.</li>
                                    </ul>
                                </div>
                            </div>

                            <div class="coating-references">
                                <h3>References</h3>
                                <ol>
                                    <li>
                                        Park, I.-S., Li, W., & Manthiram, A. (2010).
                                        Fabrication of catalyst-coated membrane-electrode assemblies by doctor blade method and their performance in fuel cells.
                                        <em>Journal of Power Sources, 195</em>(20), 7078–7082.
                                        <a href="https://doi.org/10.1016/j.jpowsour.2010.05.004" target="_blank">
                                            https://doi.org/10.1016/j.jpowsour.2010.05.004
                                        </a>
                                    </li>
                                    <li>
                                        Liu, G., Peng, S., Hou, F., Wang, X., & Fang, B. (2023).
                                        Preparation and Performance Study of the Anodic Catalyst Layer via Doctor Blade Coating for PEM Water Electrolysis.
                                        <em>Membranes, 13</em>(1), 24.
                                        <a href="https://doi.org/10.3390/membranes13010024" target="_blank">
                                            https://doi.org/10.3390/membranes13010024
                                        </a>
                                    </li>
                                </ol>
                            </div>
                            `;

                            openPopup("Knife Coating", "", animationHTML);
                        };
                    };

                        // Create CCM Fabrication Procedure button
                        const fabricationButton = document.createElement('button');

                        fabricationButton.innerHTML = 'MEA Fabrication Procedure';

                        fabricationButton.style.position = 'fixed';
                        fabricationButton.style.left = '280px';
                        fabricationButton.style.top = '475px';
                        fabricationButton.style.background = '#0f766e';
                        fabricationButton.style.color = 'white';
                        fabricationButton.style.border = 'none';
                        fabricationButton.style.borderRadius = '6px';
                        fabricationButton.style.padding = '8px 12px';
                        fabricationButton.style.cursor = 'pointer';
                        fabricationButton.style.zIndex = '9999';
                        fabricationButton.style.pointerEvents = 'auto';

                        document.body.appendChild(fabricationButton);

                        
                        fabricationButton.onclick = function() {
                            fabricationButton.style.display = 'none';
                            sprayButton.style.display = 'none';

                            const description = `
                                <style>
                                    .mea-3d-wrapper {
                                        display: flex;
                                        flex-direction: column;
                                        gap: 12px;
                                    }

                                    #mea-viewer {
                                        width: 100%;
                                        height: 420px;
                                        background: #eeeeee;
                                        border-radius: 10px;
                                        overflow: hidden;
                                        position: relative;
                                    }

                                    .mea-controls {
                                        display: flex;
                                        justify-content: center;
                                        gap: 12px;
                                    }

                                    .mea-controls button {
                                        padding: 9px 20px;
                                        border: none;
                                        border-radius: 6px;
                                        background: #0f766e;
                                        color: white;
                                        cursor: pointer;
                                    }

                                    .mea-info {
                                        padding: 12px;
                                        background: #f1f5f9;
                                        border-radius: 8px;
                                        color: #263746;
                                        min-height: 65px;
                                    }

                                    .mea-gas-info {
                                        font-size: 14px;
                                        line-height: 1.6;
                                        color: #475569;
                                    }
                                </style>

                                <div class="mea-3d-wrapper">
                                    <h3 style="text-align:center;">Membrane Electrode Assembly (MEA)</h3>

                                    <div id="mea-viewer"></div>

                                    <div class="mea-controls">
                                        <button id="mea-explode">Explode</button>
                                        <button id="mea-assemble">Assemble</button>
                                    </div>

                                    <div id="mea-layer-description" class="mea-layer-description">

                                        <button id="mea-description-close" class="mea-description-close">
                                            &times;
                                        </button>

                                        <div id="mea-layer-description-content">
                                            <h2>Layer Description</h2>
                                            <p>Click a MEA layer to view its function.</p>
                                        </div>

                                    </div>
                                    
                                </div>
                            `;

                            openPopup("MEA Fabrication Procedure", "", description);

                            setTimeout(() => {
                                const meaContainer = document.getElementById('mea-viewer');

                                if (!meaContainer) return;

                                const meaScene = new THREE.Scene();
                                meaScene.background = new THREE.Color(0xeeeeee);

                                const meaCamera = new THREE.PerspectiveCamera(
                                    45,
                                    meaContainer.clientWidth / meaContainer.clientHeight,
                                    0.1,
                                    100
                                );

                                meaCamera.position.set(3, 4, 6);
                                meaCamera.lookAt(0, 0, 0);

                                const meaRenderer = new THREE.WebGLRenderer({
                                    antialias: true
                                });

                                meaRenderer.setSize(
                                    meaContainer.clientWidth,
                                    meaContainer.clientHeight
                                );

                                meaRenderer.setPixelRatio(window.devicePixelRatio);
                                meaContainer.appendChild(meaRenderer.domElement);

                                // Adjust the 3D viewer when the window is resized
                                window.addEventListener('resize', function() {
                                    if (!meaContainer.isConnected) return;

                                    meaCamera.aspect =
                                        meaContainer.clientWidth / meaContainer.clientHeight;

                                    meaCamera.updateProjectionMatrix();

                                    meaRenderer.setSize(
                                        meaContainer.clientWidth,
                                        meaContainer.clientHeight
                                    );
                                });

                                const meaControls = new THREE.OrbitControls(
                                    meaCamera,
                                    meaRenderer.domElement
                                );

                                meaControls.enableDamping = true;
                                meaControls.dampingFactor = 0.05;

                                meaScene.add(new THREE.AmbientLight(0xffffff, 1.5));

                                const meaLight = new THREE.DirectionalLight(0xffffff, 2);
                                meaLight.position.set(4, 6, 5);
                                meaScene.add(meaLight);
     
                                const layerData = [
                                    {
                                        name: "Cathode Frame",
                                        color: 0x808080,
                                        thickness: 0.12,
                                        width: 3,
                                        depth: 2,
                                        type: "frame",
                                        info: `
                                            <h3>What it is</h3>
                                            <p>The cathode frame is made from a laminating sheet that surrounds the active reaction area of the MEA. It is a thin sheet with a central opening to accommodate the internal MEA layers.</p>

                                            <h3>Functionality</h3>
                                            <p>It provides structural support, helps hold the MEA layers in position and creates a seal around the active area to prevent gas leakage.</p>

                                            <h3>How it helps in the fuel cell stack</h3>
                                            <p>The frame helps maintain proper alignment and separation of the anode and cathode sides. Its central opening allows oxygen to reach the cathode catalyst layer while the surrounding material supports the assembly.</p>

                                            <h3>How it is made</h3>
                                            <p>The laminating sheet is cut into the required shape and size, with a central opening for the active area. The prepared sheet is then incorporated into the MEA assembly.</p>
                                        `
                                    },
                                    {
                                        name: "Cathode Gas Diffusion Layer (GDL)",
                                        color: 0x252525,
                                        thickness: 0.10,
                                        width: 2.1,
                                        depth: 1.2,
                                        type: "normal",
                                        info: `
                                            <h3>What it is</h3>
                                            <p>The gas diffusion layer is a porous sheet located between the cathode flow field and the cathode catalyst layer. It is usually made from carbon paper or carbon cloth and has a structure similar to a stiff sponge or felt.</p>

                                            <h3>Functionality</h3>
                                            <p>It distributes oxygen evenly across the catalyst layer, provides an electrical pathway for electrons and helps transfer heat and remove excess water from the reaction area.</p>

                                            <h3>How it helps in the fuel cell stack</h3>
                                            <p>Without the GDL, oxygen may not reach all parts of the catalyst layer evenly, resulting in uneven reactions and reduced performance. It also supports water management by allowing excess water to move away from the cathode reaction area.</p>

                                            <h3>How it is made</h3>
                                            <p>Carbon paper is produced by forming carbon fibres into thin sheets, while carbon cloth is made by weaving carbon fibres into a fabric. These materials are often treated with a hydrophobic coating to improve water management. A microporous layer may also be added to improve gas distribution and water removal.</p>
                                        `
                                    },
                                    {
                                        name: "Cathode Catalyst Layer",
                                        color: 0x3b3b3b,
                                        thickness: 0.045,
                                        width: 2.55,
                                        depth: 1.65,
                                        type: "normal",
                                        info: `
                                            <h3>What it is</h3>
                                            <p>The cathode catalyst layer is a thin layer located between the proton exchange membrane and the cathode gas diffusion layer. It contains catalyst particles, commonly platinum, mixed with an ionomer to help conduct protons.</p>

                                            <h3>Functionality</h3>
                                            <p>It provides active sites for the oxygen reduction reaction (ORR). Oxygen reacts with protons that have travelled through the membrane and electrons supplied through the external circuit to produce water.</p>

                                            <h3>How it helps in the fuel cell stack</h3>
                                            <p>The catalyst layer helps the oxygen reduction reaction occur efficiently. Without an effective catalyst layer, the reaction would be much slower, reducing the fuel cell's ability to generate electrical energy.</p>

                                            <h3>How it is made</h3>
                                            <p>The catalyst ink is prepared by mixing catalyst powder, ionomer, solvents and other required components. The ink can be deposited onto the membrane or gas diffusion layer using methods such as ultrasonic spray coating, slot-die coating, inkjet coating or knife casting. The deposited layer is then dried to form the catalyst layer.</p>
                                        `
                                    },
                                    {
                                        name: "Proton Exchange Membrane",
                                        color: 0x3b82f6,
                                        thickness: 0.08,
                                        width: 2.55,
                                        depth: 1.65,
                                        type: "normal",
                                        info: `
                                            <h3>What it is</h3>
                                            <p>The proton exchange membrane (PEM) is a thin polymer film located between the anode and cathode catalyst layers. It is commonly made from a proton-conducting polymer such as Nafion.</p>

                                            <h3>Functionality</h3>
                                            <p>Its main function is to allow hydrogen ions (protons, H⁺) to travel from the anode to the cathode. At the same time, it acts as an electrical insulator, preventing electrons from passing directly through it. It also separates the hydrogen and oxygen gases.</p>

                                            <h3>How it helps in the fuel cell stack</h3>
                                            <p>The membrane allows protons to reach the cathode, where they take part in the oxygen reduction reaction to produce water. By preventing direct mixing of hydrogen and oxygen and forcing electrons to travel through an external circuit, it helps the fuel cell generate electrical energy safely and efficiently.</p>

                                            <h3>How it is made</h3>
                                            <p>Proton exchange membranes are commonly produced from specially formulated polymer materials. The polymer is processed into a thin film through methods such as solution casting or extrusion. The membrane may undergo additional treatment and conditioning to improve its proton conductivity and performance.</p>
                                        `
                                    },
                                    {
                                        name: "Anode Catalyst Layer",
                                        color: 0x3b3b3b,
                                        thickness: 0.045,
                                        width: 2.55,
                                        depth: 1.65,
                                        type: "normal",
                                        info: `
                                            <h3>What it is</h3>
                                            <p>The anode catalyst layer is a thin layer located between the proton exchange membrane and the anode gas diffusion layer. It contains catalyst particles, commonly platinum, mixed with an ionomer to support proton transport.</p>

                                            <h3>Functionality</h3>
                                            <p>It provides active sites for the hydrogen oxidation reaction (HOR). Hydrogen molecules are split into protons (H⁺) and electrons (e⁻) with the help of the catalyst.</p>

                                            <h3>How it helps in the fuel cell stack</h3>
                                            <p>The catalyst layer enables hydrogen to release protons and electrons. The protons travel through the membrane towards the cathode, while the electrons travel through an external circuit to generate electrical energy.</p>

                                            <h3>How it is made</h3>
                                            <p>The catalyst ink is prepared by mixing catalyst powder, ionomer, solvents and other required components. The ink can be deposited onto the membrane or gas diffusion layer using methods such as ultrasonic spray coating, slot-die coating, inkjet coating or knife casting. The deposited layer is then dried to form the catalyst layer.</p>
                                        `
                                    },
                                    {
                                        name: "Anode Gas Diffusion Layer (GDL)",
                                        color: 0x252525,
                                        thickness: 0.10,
                                        width: 2.1,
                                        depth: 1.2,
                                        type: "normal",
                                        info: `
                                            <h3>What it is</h3>
                                            <p>The anode gas diffusion layer is a porous sheet located between the anode flow field and the anode catalyst layer. It is commonly made from carbon paper or carbon cloth, which allows hydrogen gas to pass through its porous structure.</p>

                                            <h3>Functionality</h3>
                                            <p>It distributes hydrogen evenly across the anode catalyst layer. It also provides an electrical pathway for electrons, supports heat transfer and helps maintain contact between the catalyst layer and the flow field.</p>

                                            <h3>How it helps in the fuel cell stack</h3>
                                            <p>Without the GDL, hydrogen may not reach all areas of the catalyst layer evenly, resulting in an uneven reaction and reduced fuel cell performance. It also helps maintain good electrical contact and supports water and heat management within the anode.</p>

                                            <h3>How it is made</h3>
                                            <p>Carbon paper is produced by forming carbon fibres into thin sheets, while carbon cloth is made by weaving carbon fibres into a fabric. These materials may undergo treatments to adjust their surface properties and improve water management. Some designs also include a microporous layer to improve contact with the catalyst layer.</p>
                                        `
                                    },
                                    {
                                        name: "Anode Frame",
                                        color: 0x808080,
                                        thickness: 0.12,
                                        width: 3,
                                        depth: 2,
                                        type: "frame",
                                        info: `
                                            <h3>What it is</h3>
                                            <p>The anode frame is made from a laminating sheet that surrounds the active reaction area of the MEA. It is a thin sheet with a central opening to accommodate the internal MEA layers.</p>

                                            <h3>Functionality</h3>
                                            <p>It provides structural support, helps hold the MEA layers in position and creates a seal around the active area to prevent gas leakage.</p>

                                            <h3>How it helps in the fuel cell stack</h3>
                                            <p>The frame helps maintain proper alignment and separation of the anode and cathode sides. Its central opening allows hydrogen to reach the anode catalyst layer while the surrounding material supports the assembly.</p>

                                            <h3>How it is made</h3>
                                            <p>The laminating sheet is cut into the required shape and size, with a central opening for the active area. The prepared sheet is then incorporated into the MEA assembly.</p>
                                        `
                                    }
                                ];

                                const meaLayers = [];
                                const raycaster = new THREE.Raycaster();
                                const mouse = new THREE.Vector2();

                                let exploded = false;

                                const totalHeight = layerData.reduce(
                                    (sum, layer) => sum + layer.thickness,
                                    0
                                );

                                let currentY = totalHeight / 2;

                                layerData.forEach((data, index) => {

                                    const assembledY = currentY - data.thickness / 2;

                                    const material = new THREE.MeshStandardMaterial({
                                        color: data.color,
                                        roughness: 0.65,
                                        metalness: 0.05
                                    });

                                    let layer;

                                    if (data.type === "frame") {

                                        // Create a frame with a hole in the centre
                                        layer = new THREE.Group();

                                        const holeWidth = 2.1;
                                        const holeDepth = 1.2;

                                        const horizontalSize = (data.depth - holeDepth) / 2;
                                        const verticalSize = (data.width - holeWidth) / 2;

                                        // Top and bottom frame sections
                                        const topBar = new THREE.Mesh(
                                            new THREE.BoxGeometry(data.width, data.thickness, horizontalSize),
                                            material
                                        );

                                        topBar.position.z = (holeDepth / 2) + (horizontalSize / 2);

                                        const bottomBar = new THREE.Mesh(
                                            new THREE.BoxGeometry(data.width, data.thickness, horizontalSize),
                                            material
                                        );

                                        bottomBar.position.z = -(holeDepth / 2) - (horizontalSize / 2);

                                        // Left and right frame sections
                                        const leftBar = new THREE.Mesh(
                                            new THREE.BoxGeometry(verticalSize, data.thickness, holeDepth),
                                            material
                                        );

                                        leftBar.position.x = -(holeWidth / 2) - (verticalSize / 2);

                                        const rightBar = new THREE.Mesh(
                                            new THREE.BoxGeometry(verticalSize, data.thickness, holeDepth),
                                            material
                                        );

                                        rightBar.position.x = (holeWidth / 2) + (verticalSize / 2);

                                        layer.add(topBar, bottomBar, leftBar, rightBar);

                                        // Link the frame sections to their parent layer
                                        layer.children.forEach(child => {
                                            child.userData.layerGroup = layer;
                                        });

                                    } else {

                                        const geometry = new THREE.BoxGeometry(
                                            data.width,
                                            data.thickness,
                                            data.depth
                                        );

                                        layer = new THREE.Mesh(geometry, material);
                                        layer.userData.layerGroup = layer;
                                    }

                                    layer.position.y = assembledY;

                                    layer.userData = {
                                        ...layer.userData,
                                        name: data.name,
                                        info: data.info,
                                        assembledY: assembledY,
                                        explodedY: (3 - index) * 0.65
                                    };

                                    // Keep the frame children linked after assigning parent information
                                    layer.children.forEach(child => {
                                        child.userData.layerGroup = layer;
                                    });

                                    meaScene.add(layer);
                                    meaLayers.push(layer);

                                    currentY -= data.thickness;
                                });


                                // Layer labels
                                const labelSprites = [];

                                function createMEALabel(text) {
                                    const canvas = document.createElement('canvas');
                                    canvas.width = 2048;
                                    canvas.height = 256;

                                    const ctx = canvas.getContext('2d');
                                    ctx.font = "bold 65px Arial";
                                    ctx.fillStyle = "#172b3b";
                                    ctx.textAlign = "left";
                                    ctx.textBaseline = "middle";
                                    ctx.fillText(text, 30, 128);

                                    const texture = new THREE.CanvasTexture(canvas);

                                    const sprite = new THREE.Sprite(
                                        new THREE.SpriteMaterial({
                                            map: texture,
                                            transparent: true
                                        })
                                    );

                                    sprite.scale.set(4.4, 0.55, 1);
                                    return sprite;
                                }

                                meaLayers.forEach((mesh, index) => {
                                    const label = createMEALabel(layerData[index].name);

                                    // Move labels further to the right of the MEA layers
                                    label.position.set(3.9, mesh.position.y, 0);
                                    label.scale.set(4.4, 0.55, 1);

                                    label.visible = false;

                                    meaScene.add(label);
                                    labelSprites.push(label);
                                });

                                // Hydrogen and oxygen side labels
                                function createSideLabel(text, position, color) {
                                    const label = createMEALabel(text);
                                    label.position.copy(position);
                                    label.scale.set(4.4, 0.55, 1);
                                    label.material.color.set(color);
                                    meaScene.add(label);
                                }

                                createSideLabel(
                                    "CATHODE: OXYGEN IN / WATER OUT",
                                    new THREE.Vector3(-2.8, 2.5, 0),
                                    0x2563eb
                                );

                                createSideLabel(
                                    "ANODE: HYDROGEN IN",
                                    new THREE.Vector3(-2.8, -2.5, 0),
                                    0xdc2626
                                );

                                // Close the layer description popup
                                document.getElementById('mea-description-close').addEventListener('click', function() {
                                    document.getElementById('mea-layer-description').style.display = 'none';
                                });

                                // Click on a layer to show its function
                                meaRenderer.domElement.addEventListener('click', function(event) {
                                    const rect = meaRenderer.domElement.getBoundingClientRect();

                                    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
                                    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

                                    raycaster.setFromCamera(mouse, meaCamera);

                                    // Detect clicks on the layers, including frame sections
                                    const hits = raycaster.intersectObjects(meaLayers, true);

                                    if (hits.length > 0) {
                                        const clickedObject = hits[0].object;

                                        // Identify the complete layer that was clicked
                                        const selectedLayer =
                                            clickedObject.userData.layerGroup || clickedObject;

                                        // Display the selected layer's information
                                        const descriptionBox = document.getElementById('mea-layer-description');
                                        const descriptionContent = document.getElementById('mea-layer-description-content');

                                        descriptionContent.innerHTML =
                                        "<h2>" + selectedLayer.userData.name + "</h2>" +
                                        selectedLayer.userData.info;

                                        descriptionBox.style.display = 'block';

                                        // Remove highlights from all layers
                                        meaLayers.forEach(layer => {
                                            layer.traverse(object => {
                                                if (object.material && object.material.emissive) {
                                                    object.material.emissive.setHex(0x000000);
                                                }
                                            });
                                        });

                                        // Highlight the selected layer
                                        selectedLayer.traverse(object => {
                                            if (object.material && object.material.emissive) {
                                                object.material.emissive.setHex(0x333333);
                                            }
                                        });
                                    }
                                });

                                // Explode layers
                                document.getElementById('mea-explode').onclick = function() {
                                    exploded = true;

                                    meaLayers.forEach((mesh, index) => {
                                        mesh.userData.targetY = mesh.userData.explodedY;
                                        labelSprites[index].visible = true;
                                    });
                                };

                                // Assemble layers
                                document.getElementById('mea-assemble').onclick = function() {
                                    exploded = false;

                                    meaLayers.forEach((mesh, index) => {
                                        mesh.userData.targetY = mesh.userData.assembledY;
                                        labelSprites[index].visible = false;
                                    });
                                };

                                // Animation loop
                                function animateMEA() {
                                    if (!meaContainer.isConnected) {
                                        meaRenderer.dispose();
                                        meaControls.dispose();
                                        return;
                                    }

                                    requestAnimationFrame(animateMEA);

                                    // Animate the layers moving between assembled and exploded positions
                                    meaLayers.forEach(mesh => {
                                        if (mesh.userData.targetY !== undefined) {
                                            mesh.position.y +=
                                                (mesh.userData.targetY - mesh.position.y) * 0.08;
                                        }
                                    });

                                    // Keep layer labels aligned with their corresponding layers
                                    labelSprites.forEach((label, index) => {
                                        label.position.y = meaLayers[index].position.y;
                                    });

                                    meaControls.update();
                                    meaRenderer.render(meaScene, meaCamera);
                                }

                                animateMEA();

                            }, 100);
                        };

                        componentGroup.userData.fabricationButton = fabricationButton;
                        
                        componentGroup.userData.sprayButton = sprayButton;
                    }

                // Adjust label for flipped components
                if (componentGroup.rotation.x === Math.PI) {
                    label.rotation.x = Math.PI;
                    label.position.y *= -1;
                }

                scene.add(componentGroup);
                componentMeshes.push(componentGroup);

                // Save original position for animation
                originalPositions.set(componentGroup, componentGroup.position.clone());

            } else {
                console.error(`Could not find mesh object in ${component.path}`);
            }

            loadComponent(index + 1);
        },
        undefined,
        error => {
            console.error(`Error loading ${component.path}:`, error);
            loadComponent(index + 1);
        }
    );
}

/**
 * Callback invoked when all components finish loading.
 * Initializes raycaster for component interaction.
 */
function onAllComponentsLoaded() {
    console.log(`All ${componentMeshes.length} components loaded successfully.`);
    setupRaycaster();
}


// ============================================================================
// SECTION 7: UI & INTERACTION
// ============================================================================

let isPopupOpen = false;

/**
 * Opens the component information popup with description and extras.
 * @param {string} name - Component name
 * @param {string} descriptionHTML - HTML content for the description section
 * @param {string} extraHTML - HTML content for videos, images, etc.
 */
function openPopup(name, descriptionHTML = "", extraHTML = "") {
    const popup = document.getElementById('component-popup');
    const title = document.getElementById('popup-title');
    const desc = document.getElementById('popup-description');
    const extra = document.getElementById('popup-extra');

        // Hide Spraying Methods button whenever a popup opens
    componentMeshes.forEach(group => {
        if (group.userData.sprayButton) {
            group.userData.sprayButton.style.display = 'none';
        }
    });

    // Ensure popup appears above other buttons
    document.getElementById('popup-overlay').style.zIndex = '10000';

    title.textContent = humanizeFileName(name);
    desc.innerHTML = descriptionHTML;
    extra.innerHTML = extraHTML;

    componentMeshes.forEach(group => {
    if (group.userData.sprayButton) {
        group.userData.sprayButton.style.display = 'none';
    }

    if (group.userData.fabricationButton) {
        group.userData.fabricationButton.style.display = 'none';
    }
});

    popup.style.display = 'flex';
    isPopupOpen = true;
}

    // Close button event listener
    document.getElementById('popup-close').addEventListener('click', () => {
        document.getElementById('component-popup').style.display = 'none';
        document.getElementById('popup-description').innerHTML = "";
        document.getElementById('popup-extra').innerHTML = "";
        isPopupOpen = false;

        componentMeshes.forEach(group => {
            if (group.userData.sprayButton) {
                group.userData.sprayButton.style.display = 'block';
            }

            if (group.userData.fabricationButton) {
                group.userData.fabricationButton.style.display = 'block';
            }
        });
    });

   

// Prevent popup click from triggering raycaster
document.getElementById('popup-overlay').addEventListener('pointerdown', e => {
    e.stopPropagation();
});

/**
 * Sets up raycaster for detecting component clicks.
 * Displays popup with component information when clicked.
 * Called after all models are loaded.
 */
function setupRaycaster() {
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    window.addEventListener('pointerdown', (event) => {
        // Ignore clicks while popup is open
        if (isPopupOpen) return;

        // Use canvas bounding rect to compute normalized device coords.
        // This fixes coordinate mismatches on mobile or when the canvas
        // doesn't fill the full window (embedded, scrolled, or CSS-scaled).
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(componentMeshes, true);

        if (intersects.length === 0) return;

        // Find the first intersection that belongs to a known component
        const componentNames = COMPONENT_FILES.map(c => c.name);
        const hit = intersects.find(i => {
            let obj = i.object;
            while (obj) {
                if (componentNames.includes(obj.name)) return true;
                obj = obj.parent;
            }
            return false;
        });
        if (!hit) return;

        // Climb from the hit object to the named component mesh
        let clickedObject = hit.object;
        while (clickedObject && !componentNames.includes(clickedObject.name)) {
            clickedObject = clickedObject.parent;
        }
        if (!clickedObject) return;

        console.log("Component clicked:", clickedObject.name);

            let description = "";
            let extra = "";

            // Component-specific information displayed in popup
            switch(clickedObject.name) {
                case "end_plate":
                    description = `
                        <h2 style="font-size: 1.25rem;">What it is</h2>
                        <p>
                        The end plate sits at the very top and bottom of the fuel cell stack.
                        It provides structural support and keeps all internal layers compressed.
                        </p>

                        <h2 style="font-size: 1.25rem;">Functionality</h2>
                        <p>
                        End plates distribute clamping pressure evenly across the stack,
                        prevent leaks, and protect the internal layers from bending or misalignment.
                        </p>

                        <h2 style="font-size: 1.25rem;">How it helps</h2>
                        <p>
                        Without end plates, the stack would lose compression, electrical contact,
                        and sealing, leading to poor performance or failure.
                        </p>
                    `;
                    break;
                case "current_collector":
                    description = 
                    `
                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        What it is
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        The current collector is a thin plate or mesh inside a fuel cell stack that helps move electricity out of the cell.
                        It sits on the outside of the other layers and touches the part that produces the electrical energy.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        Functionality
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        Its job is to pick up the electrons created during the fuel cell reaction and guide them to the outside circuit.
                        It also spreads the electrical flow evenly so the cell works smoothly.
                        In some designs, it also helps press the inner layers together so everything stays in good contact.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it helps in the fuel cell stack
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        Without the current collector, the fuel cell cannot deliver power to anything outside the stack.
                        It acts like a bridge between the chemical reaction inside and the electrical output outside.
                        It also reduces energy loss by making sure the electricity travels through a low resistance path,
                        improving the overall performance of the stack.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it is made
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 10px; color: #333;">
                        Current collectors are usually made from metals that conduct electricity very well.
                        Common choices are thin stainless steel plates, nickel plates, or copper plates.
                        Some designs use metal meshes or metal foams.
                        </p>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 0; color: #333;">
                        They may also be given a coating to prevent rust, improve contact, or reduce resistance.
                        These coatings can be carbon based or special thin metal layers.
                        The plates are shaped by stamping, cutting, or pressing so they fit perfectly into the stack.
                        </p>
                    `;
                    break;
                case "flow_field_channel_plate":
                    description = `
                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        What it is
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        The bipolar plate is a solid plate that sits between two fuel cells inside the stack.
                        One side of the plate faces one cell, and the other side faces the next cell.
                        It separates the cells while also helping them work together.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        Functionality
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        The plate has small channels carved into it.
                        These channels guide the fuel and air across the cell surface.
                        The plate also carries electricity from one cell to the next, helping them connect in a series to build higher voltage.
                        It also helps remove heat and water from the cell, keeping everything balanced.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it helps in the fuel cell stack
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        Without the bipolar plate, the stack would not be able to move gases properly or link the cells together electrically.
                        The plate makes sure the fuel and air spread evenly so the reaction happens smoothly.
                        It also joins each cell to the next one, so the total power of the whole stack can be delivered safely.
                        It supports temperature control and water control, which keeps the stack stable over long use.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it is made
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 10px; color: #333;">
                        Bipolar plates are usually made from graphite, coated metal, or special polymers mixed with carbon.
                        The channels are made by machining, stamping, molding, or pressing.
                        </p>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 0; color: #333;">
                        When metal is used, a thin protective coating is added to stop rust and reduce electrical resistance.
                        The final shape must be precise so the gases flow correctly and the plate fits tightly in the stack.
                        </p>
                    `;
                    break;
                case "gas_distribution_layer":
                    description = `
                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        What it is
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        The gas distribution layer is a porous sheet that sits between the bipolar plate and the inner layers of the fuel cell.
                        It looks a bit like a stiff sponge or felt made from carbon.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        Functionality
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        Its job is to spread the fuel and air evenly across the entire reaction area.
                        Because it is porous, gases can move through it in many directions.
                        It also helps move heat and water out of the reaction zone.
                        Another small but important role is helping the electrical current travel smoothly from the inner layers to the plates.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it helps in the fuel cell stack
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        Without the gas distribution layer, gases would only travel through the main channels of the bipolar plate and would not reach all parts of the cell.
                        This would create uneven reactions and lower performance.
                        The layer makes sure every part of the cell gets the right amount of fuel and air.
                        It also supports water control by letting extra water escape, and it helps keep the temperature steady.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it is made
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 10px; color: #333;">
                        The layer is usually made from carbon paper or carbon cloth.
                        Carbon paper is made by pressing carbon fibers into a thin sheet.
                        Carbon cloth is woven from carbon yarns.
                        </p>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 0; color: #333;">
                        Both types are treated with a water resistant coating to help manage moisture.
                        Sometimes a thin layer of micro porous material is added on top to improve gas flow and water control.
                        </p>
                    `;
                    break;

                case "gas_diffusion_layer":
                    description = `
                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        What it is
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        The gas distribution layer is a porous sheet that sits between the bipolar plate and the inner layers of the fuel cell.
                        It looks a bit like a stiff sponge or felt made from carbon.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        Functionality
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        Its job is to spread the fuel and air evenly across the entire reaction area.
                        Because it is porous, gases can move through it in many directions.
                        It also helps move heat and water out of the reaction zone.
                        Another small but important role is helping the electrical current travel smoothly from the inner layers to the plates.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it helps in the fuel cell stack
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        Without the gas distribution layer, gases would only travel through the main channels of the bipolar plate and would not reach all parts of the cell.
                        This would create uneven reactions and lower performance.
                        The layer makes sure every part of the cell gets the right amount of fuel and air.
                        It also supports water control by letting extra water escape, and it helps keep the temperature steady.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it is made
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 10px; color: #333;">
                        The layer is usually made from carbon paper or carbon cloth.
                        Carbon paper is made by pressing carbon fibers into a thin sheet.
                        Carbon cloth is woven from carbon yarns.
                        </p>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 0; color: #333;">
                        Both types are treated with a water resistant coating to help manage moisture.
                        Sometimes a thin layer of micro porous material is added on top to improve gas flow and water control.
                        </p>
                    `;
                    break;
                
                case "catalyst_coated_membrane":
                    description = `
                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        What it is
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        The catalyst coated membrane is the heart of the fuel cell.
                        It is a thin plastic like sheet that can move charged particles, and both sides of this sheet are covered with a special powder called the catalyst.
                        This catalyst helps the fuel cell reaction happen faster.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        Functionality
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        The membrane lets certain charged particles pass through it while blocking gases.
                        The catalyst on each side helps break the fuel and air into smaller parts so they can react.
                        On one side, the fuel splits into electrons and charged particles.
                        The charged particles move through the membrane, while the electrons take an outside path to create electricity.
                        On the other side, the charged particles meet the air and complete the reaction to form water.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it helps in the fuel cell stack
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 16px; color: #333;">
                        This layer is where almost all of the energy conversion happens.
                        Without it, the fuel cell cannot create electricity.
                        It holds the two main chemical reactions and keeps the fuel and air separated so they do not mix directly.
                        It also allows the charged particles to travel safely while forcing the electrons to flow through the circuit that produces useful power.
                        </p>

                        <h2 style="font-size: 1.25rem; margin-bottom: 6px; color: #1f2933;">
                        How it is made
                        </h2>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 10px; color: #333;">
                        The membrane is usually made from a special plastic material that can carry charged particles.
                        This membrane is cleaned, prepared, and then coated with a very thin layer of catalyst powder, usually a precious metal mixed with carbon.
                        </p>
                        <p style="font-size: 1rem; line-height: 1.6; margin-bottom: 20px; color: #333;">
                        The Proton Exchange Membrane is commonly made from Nafion because it has high proton conductivity and very low electronic conductivity. It allows hydrogen protons to move from the anode to the cathode while blocking electrons and gases.
                        </p>
                        <video width="100%" controls>
                            <source src="MpVideo3.mp4" type="video/mp4">
                        </video>
                    `;
                    break;
                case "end_plate":
                    description = `
                        <h2 style="font-size: 1.25rem;">What it is</h2>
                        <p>
                        The end plate sits at the very top and bottom of the fuel cell stack.
                        It provides structural support and keeps all internal layers compressed.
                        </p>

                        <h2 style="font-size: 1.25rem;">Functionality</h2>
                        <p>
                        End plates distribute clamping pressure evenly across the stack,
                        prevent leaks, and protect the internal layers from bending or misalignment.
                        </p>

                        <h2 style="font-size: 1.25rem;">How it helps</h2>
                        <p>
                        Without end plates, the stack would lose compression, electrical contact,
                        and sealing, leading to poor performance or failure.
                        </p>
                    `;
                    break;

                default:
                    description = `<p>No extra info available.</p>`;
            }

            // Reset all first
            componentMeshes.forEach(resetComponentColor);

            // Highlight selected
            highlightComponent(intersects[0].object.parent);

            openPopup(clickedObject.name, description, extra);
        }
    );
}


// --- Call this when all components are loaded ---
function onAllComponentsLoaded() {
    console.log(`All ${componentMeshes.length} components loaded successfully.`);
    setupRaycaster();
}

// Start loading all components
loadComponent(0);


// ============================================================================
// SECTION 8: ANIMATION LOGIC
// ============================================================================

const partsToAnimate = [];

/**
 * Animates explosion or assembly of fuel cell stack.
 * Creates animation targets for all components.
 * @param {boolean} explode - True for explosion, false for assembly
 */
function animateExplosion(explode) {
    if (componentMeshes.length === 0) return;
    partsToAnimate.length = 0;

    componentMeshes.forEach(mesh => {
        const assembledPos = originalPositions.get(mesh);
        const offset = mesh.userData.explosionOffset || 0;
        const manualYShift = mesh.userData.manualYShift || 0;

        const targetPos = new THREE.Vector3();
        targetPos.x = assembledPos.x;
        targetPos.z = assembledPos.z;

        if (explode) {
            // Exploded view: spread out layers and show labels
            targetPos.y = (offset * EXPLOSION_SCALE) + manualYShift;
            if (mesh.userData.label) {
                mesh.userData.label.visible = true;
            }
        } else {
            // Assembled view: compress layers and hide labels
            targetPos.y = assembledPos.y;
            if (mesh.userData.label) {
                mesh.userData.label.visible = false;
            }
        }

        partsToAnimate.push({
            part: mesh,
            start: mesh.position.clone(),
            target: targetPos,
            elapsed: 0
        });
    });
}

// Event listeners for explode/assemble buttons
document.getElementById('explode-button').addEventListener('click', () => {
    animateExplosion(true);
});

document.getElementById('assemble-button').addEventListener('click', () => {
    animateExplosion(false);
});


// ============================================================================
// SECTION 9: MAIN ANIMATION LOOP
// ============================================================================

/**
 * Main render loop using requestAnimationFrame.
 * Updates animation progress, camera controls, and renders the scene.
 */
function animate() {
    requestAnimationFrame(animate);

    const delta = clock.getDelta();
    const duration = ANIMATION_DURATION;

    // Update animation progress for all moving parts
    partsToAnimate.forEach(anim => {
        anim.elapsed += delta;
        const progress = Math.min(1, anim.elapsed / duration);
        anim.part.position.lerpVectors(anim.start, anim.target, progress);
    });

    controls.update();
    
    // Keep labels facing camera in exploded view
    renderer.render(scene, camera);
}

// Start the animation loop
animate();