#pragma once

#include <Arduino.h>
#include <Servo.h>

#include "Position_tracking.h"

extern const uint8_t SERVO_X_PIN;
extern const uint8_t SERVO_Y_PIN;
extern const ServoPlotterGeometry PLOTTER_GEOMETRY;

extern Servo xServo;
extern Servo yServo;

void configureServos();
bool moveToXY(float x, float y);
Point2D getEstimatedXY();
