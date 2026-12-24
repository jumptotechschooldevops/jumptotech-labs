variable "service_name" {
  type        = string
  description = "Name of the service this configuration manages."
}

variable "environment" {
  type        = number
  description = "Deployment environment this configuration describes."
  default     = "prod"
}
