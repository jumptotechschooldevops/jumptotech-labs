output "public_ip" {
  description = "Elastic IP. Give this to the owner to create the DNS A record for labs.jump2techdevops.com by hand — DNS changes need explicit, separate approval and are not made by this plan."
  value       = aws_eip.host.public_ip
}

output "instance_id" {
  value = aws_instance.host.id
}

output "ssm_connect_command" {
  description = "No SSH key exists or is needed. Connect with:"
  value       = "aws ssm start-session --target ${aws_instance.host.id} --region ${var.aws_region}"
}

output "security_group_id" {
  value = aws_security_group.edge.id
}

output "iam_role_arn" {
  value = aws_iam_role.host.arn
}
