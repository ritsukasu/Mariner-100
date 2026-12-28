import * as THREE from 'three'

export const ROWS = 10
const turn = new THREE.Matrix4()
const squash = new THREE.Matrix4()

// Same hinge maths as link_pose() in the Blender script, so the bracelet can be re-posed live.
export function linkPose(side, row, curl, out = new THREE.Matrix4()) {
  const half = 3.95 / 2
  let phi = 0.32
  let y = 24.6
  let z = -3.7
  for (let i = 1; i < row; i++) {
    y += half * Math.cos(phi)
    z -= half * Math.sin(phi)
    phi += curl
    y += half * Math.cos(phi)
    z -= half * Math.sin(phi)
  }
  out.makeTranslation(0, side * y, z).multiply(turn.makeRotationX(-side * phi))
  if (row <= ROWS) out.multiply(squash.makeScale(1 - 0.018 * (row - 1), 1, 1))
  return out
}

// `off` (0..1) takes the strap off the way a real one comes off: each half leaves in one piece, end link and
// spring bar included, first easing out from between the lugs and then sliding clear of the frame.
export function poseBracelet(nodes, curl, off = 0) {
  const away = 4 * off + 66 * off ** 3
  const place = (n, side, row) => {
    linkPose(side, row, curl, n.matrix).decompose(n.position, n.quaternion, n.scale)
    n.position.y += side * away
  }
  for (const [side, tag] of [[1, 'Top'], [-1, 'Bottom']]) {
    for (let row = 1; row <= ROWS; row++) {
      const n = nodes[`Link_${tag}_${String(row).padStart(2, '0')}`]
      if (n) place(n, side, row)
    }
    const end = nodes[`End_Link_${tag}`]
    if (end) end.position.y = side * away
  }
  if (nodes.Clasp) place(nodes.Clasp, -1, ROWS + 1)
}
