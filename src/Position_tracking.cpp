#include "Position_tracking.h"

#include <math.h>

namespace {
constexpr float PI_F = 3.14159265f;
}

float beltLengthFromServoAngle(float angleDeg, float zeroAngleDeg,
                               float zeroLengthMm, float spoolRadiusMm) {
  const float deltaRadians = (angleDeg - zeroAngleDeg) * (PI_F / 180.0f);
  return zeroLengthMm + (deltaRadians * spoolRadiusMm);
}

float servoAngleFromBeltLength(float beltLengthMm, float zeroAngleDeg,
                               float zeroLengthMm, float spoolRadiusMm) {
  if (spoolRadiusMm == 0.0f) {
    return zeroAngleDeg;
  }

  const float deltaRadians = (beltLengthMm - zeroLengthMm) / spoolRadiusMm;
  return zeroAngleDeg + (deltaRadians * (180.0f / PI_F));
}

Point2D calculatePointFromBeltLengths(float leftLengthMm, float rightLengthMm,
                                      float leftAnchorX, float leftAnchorY,
                                      float rightAnchorX, float rightAnchorY) {
  const float dx = rightAnchorX - leftAnchorX;
  const float dy = rightAnchorY - leftAnchorY;
  const float anchorDistance = sqrtf((dx * dx) + (dy * dy));

  if (anchorDistance <= 0.0f || leftLengthMm <= 0.0f || rightLengthMm <= 0.0f) {
    return {0.0f, 0.0f, false};
  }

  if (leftLengthMm + rightLengthMm < anchorDistance ||
      fabsf(leftLengthMm - rightLengthMm) > anchorDistance) {
    return {0.0f, 0.0f, false};
  }

  const float a = ((leftLengthMm * leftLengthMm) -
                   (rightLengthMm * rightLengthMm) +
                   (anchorDistance * anchorDistance)) /
                  (2.0f * anchorDistance);
  const float hSquared = (leftLengthMm * leftLengthMm) - (a * a);

  if (hSquared < 0.0f) {
    return {0.0f, 0.0f, false};
  }

  const float h = sqrtf(hSquared);
  const float ux = dx / anchorDistance;
  const float uy = dy / anchorDistance;
  const float baseX = leftAnchorX + (a * ux);
  const float baseY = leftAnchorY + (a * uy);

  const float intersection1X = baseX + (-uy * h);
  const float intersection1Y = baseY + (ux * h);
  const float intersection2X = baseX - (-uy * h);
  const float intersection2Y = baseY - (ux * h);

  if (intersection1Y >= intersection2Y) {
    return {intersection1X, intersection1Y, true};
  }

  return {intersection2X, intersection2Y, true};
}

Point2D calculatePointFromServoAngles(float leftAngleDeg, float rightAngleDeg,
                                      const ServoPlotterGeometry& geometry) {
  const float leftLengthMm =
      beltLengthFromServoAngle(leftAngleDeg, geometry.leftZeroAngleDeg,
                               geometry.leftZeroLengthMm,
                               geometry.leftSpoolRadiusMm);
  const float rightLengthMm =
      beltLengthFromServoAngle(rightAngleDeg, geometry.rightZeroAngleDeg,
                               geometry.rightZeroLengthMm,
                               geometry.rightSpoolRadiusMm);

  return calculatePointFromBeltLengths(leftLengthMm, rightLengthMm,
                                       geometry.leftAnchorX,
                                       geometry.leftAnchorY,
                                       geometry.rightAnchorX,
                                       geometry.rightAnchorY);
}

BeltLengths calculateBeltLengthsFromPoint(float x, float y,
                                          const ServoPlotterGeometry& geometry) {
  const float leftDx = x - geometry.leftAnchorX;
  const float leftDy = y - geometry.leftAnchorY;
  const float rightDx = x - geometry.rightAnchorX;
  const float rightDy = y - geometry.rightAnchorY;

  const float leftLengthMm = sqrtf((leftDx * leftDx) + (leftDy * leftDy));
  const float rightLengthMm = sqrtf((rightDx * rightDx) + (rightDy * rightDy));

  return {leftLengthMm, rightLengthMm, true};
}

ServoAngles calculateServoAnglesFromPoint(float x, float y,
                                          const ServoPlotterGeometry& geometry) {
  const BeltLengths lengths = calculateBeltLengthsFromPoint(x, y, geometry);

  if (!lengths.valid) {
    return {0.0f, 0.0f, false};
  }

  const float leftDeg =
      servoAngleFromBeltLength(lengths.leftMm, geometry.leftZeroAngleDeg,
                               geometry.leftZeroLengthMm,
                               geometry.leftSpoolRadiusMm);
  const float rightDeg =
      servoAngleFromBeltLength(lengths.rightMm, geometry.rightZeroAngleDeg,
                               geometry.rightZeroLengthMm,
                               geometry.rightSpoolRadiusMm);

  return {leftDeg, rightDeg, true};
}

