export async function ask(client, input) {
  const result = await client.callTool({ name: 'compare_completion_month', arguments: input })
  if (result.isError) throw new Error(result.content[0].text)
  return result
}
