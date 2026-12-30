"use client";

import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ChairModel } from "@/lib/office-3d/placement";

// Gộp các bộ phận theo đỉnh màu để mỗi ghế chỉ cần một lần vẽ.
// Trục +Z nằm sau lưng ghế, đồng hướng với phía người ngồi của bàn.
function createChair(model: ChairModel) {
  const parts: BufferGeometry[] = [];
  const cloth = model === "HONG" ? "#f884b0" : "#7a8794";
  const trim = model === "HONG" ? "#c94f81" : "#53616e";
  const frame = "#35404a", grip = "#28313a", steel = "#9daab4";
  function part(geo: BufferGeometry, color: string, x: number, y: number, z: number, tilt = 0, yaw = 0) {
    const geometry = geo.index ? geo.toNonIndexed() : geo;
    const rgb = new Color(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.rotateX(tilt).rotateY(yaw).translate(x, y, z);
    parts.push(geometry);
  }
  const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
  const cylinder = (radius: number, height: number) => new CylinderGeometry(radius, radius, height, 12);

  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5 + .2, x = Math.sin(a), z = Math.cos(a);
    part(box(.042,.033,.31), frame, .164*x,.1,.164*z, .128,a);
    part(cylinder(.019,.043), frame, .304*x,.062,.304*z);
    part(cylinder(.03,.05).rotateZ(Math.PI/2), grip, .304*x,.03,.304*z, 0,a);
    part(cylinder(.014,.055).rotateZ(Math.PI/2), steel, .304*x,.03,.304*z, 0,a);
  }
  part(new CylinderGeometry(.043,.058,.112,16), frame, 0,.137,0);
  part(cylinder(.034,.122), grip, 0,.224,0);
  part(cylinder(.022,.11), steel, 0,.327,0);
  part(box(.22,.061,.235), frame, 0,.378,0);
  part(box(.47,.046,.438), frame, 0,.404,0);
  part(new RoundedBoxGeometry(.51,.092,.472,2,.043), cloth, 0,.459,-.008);
  for (const side of [-1, 1]) {
    part(box(.127,.035,.079), frame, .23*side,.408,.014);
    part(box(.033,.252,.076), frame, .281*side,.529,.012);
    part(new RoundedBoxGeometry(.065,.04,.244,1,.019), grip, .281*side,.654,0);
  }
  part(box(.086,.045,.293), frame, 0,.411,.19);
  part(box(.082,.374,.041), frame, 0,.576,.332,.094);
  const back = new RoundedBoxGeometry(.483,.506,.087,2,.043);
  const pos = back.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / .2415;
    pos.setZ(i, pos.getZ(i) - .054*u*u + .011*Math.cos(pos.getY(i)*12));
    pos.setY(i, pos.getY(i) * (1 - .1*u**8));
  }
  back.computeVertexNormals();
  part(back, cloth, 0,.811,.292,.129);
  part(box(.10,.152,.048), frame, 0,.673,.329,.115);
  part(box(.286,.046,.023), frame, 0,.723,.35);
  part(box(.062,.012,.004), steel, 0,.723,.363);
  part(new RoundedBoxGeometry(.363,.09,.046,1,.021), trim, 0,.622,.233,.13);
  return mergeGeometries(parts);
}

const chairs = { XAM: createChair("XAM"), HONG: createChair("HONG") };

export function OfficeChair({ model }: { model: ChairModel }) {
  return <mesh name="office-chair" geometry={chairs[model]} castShadow receiveShadow>
    <meshStandardMaterial vertexColors roughness={.78} />
  </mesh>;
}
